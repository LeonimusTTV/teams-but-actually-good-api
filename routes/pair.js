const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const PairingSession = require('../models/pairingSession');
const {
  PAIRING_TTL_SECONDS,
  POLL_INTERVAL_SECONDS,
  SYNC_TOKEN_EXPIRES_IN,
  generatePairingId,
  generateUserCode,
  hashPairingId,
  isValidPairingId,
} = require('../lib/pairing');

/*
 * Login from Teams without cookies (they are third-party cookies there):
 * 1. Teams calls POST /pair/start, gets a secret pairingId and a userCode.
 * 2. Teams opens /auth/discord?pair=<userCode> in a tab. After the Discord
 *    login, the user confirms that the code matches the one shown in Teams.
 * 3. Teams polls POST /pair/poll with the pairingId and receives a JWT once
 *    the login is confirmed. It then sends it as a Bearer token.
 */

const startLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

// One poll every POLL_INTERVAL_SECONDS during PAIRING_TTL_SECONDS, with margin
const pollLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Math.ceil((PAIRING_TTL_SECONDS / POLL_INTERVAL_SECONDS) * 1.5),
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/start', startLimiter, async (req, res) => {
  try {
    // No TTL index (autoIndex is disabled): clean up expired sessions here
    await PairingSession.deleteMany({ expiresAt: { $lt: new Date() } });

    let userCode = generateUserCode();
    while (await PairingSession.exists({ userCode })) {
      userCode = generateUserCode();
    }

    const pairingId = generatePairingId();
    await PairingSession.create({
      pairingIdHash: hashPairingId(pairingId),
      userCode,
      expiresAt: new Date(Date.now() + PAIRING_TTL_SECONDS * 1000),
    });

    res.json({
      pairingId,
      userCode,
      verificationPath: `/v1/auth/discord?pair=${userCode}`,
      expiresIn: PAIRING_TTL_SECONDS,
      interval: POLL_INTERVAL_SECONDS,
    });
  } catch (error) {
    console.error('Pairing start error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/poll', pollLimiter, async (req, res) => {
  const { pairingId } = req.body ?? {};
  if (!isValidPairingId(pairingId)) {
    return res.status(400).json({ error: 'Invalid pairingId' });
  }

  const pairingIdHash = hashPairingId(pairingId);
  const now = new Date();

  try {
    // Atomic: a token is issued only once per pairing
    const approved = await PairingSession.findOneAndDelete({
      pairingIdHash,
      status: 'approved',
      expiresAt: { $gt: now },
    });

    if (approved) {
      const token = jwt.sign({ id: approved.authId }, process.env.JWT_SECRET, {
        expiresIn: SYNC_TOKEN_EXPIRES_IN,
        algorithm: 'HS256',
      });
      return res.json({ status: 'approved', token });
    }

    const pending = await PairingSession.exists({
      pairingIdHash,
      status: 'pending',
      expiresAt: { $gt: now },
    });

    if (pending) {
      return res.json({ status: 'pending' });
    }

    res.status(410).json({ status: 'expired' });
  } catch (error) {
    console.error('Pairing poll error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
