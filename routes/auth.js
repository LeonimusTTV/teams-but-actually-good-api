const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const jwt = require("jsonwebtoken");
const userData = require('../models/userData');
const PairingSession = require('../models/pairingSession');
const { isValidUserCode, escapeHtml, renderPage } = require('../lib/pairing');

const PAIR_COOKIE_PATH = '/v1/auth/pair';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});
router.use(authLimiter);

router.get('/discord', function (req, res, next) {
  const { pair } = req.query;
  if (pair !== undefined && !isValidUserCode(pair)) {
    return res.status(400).send(renderPage('Invalid link', `
      <h1>Invalid link</h1>
      <p>This login link is not valid. Start the login again from Teams.</p>`));
  }

  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
    maxAge: 5 * 60 * 1000,
  });

  // Login started from Teams (see routes/pair.js)
  if (pair) {
    res.cookie('oauth_pair', pair, {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      maxAge: 5 * 60 * 1000,
    });
  } else {
    res.clearCookie('oauth_pair');
  }

  res.redirect(`https://discord.com/oauth2/authorize?client_id=${process.env.DISCORD_CLIENT_ID}&response_type=code&redirect_uri=${encodeURIComponent(process.env.DISCORD_REDIRECT_URI)}&scope=identify&state=${state}`);
});

router.get("/discord/callback", async function (req, res, next) {
  const { code, state } = req.query;
  const savedState = req.cookies['oauth_state'];
  const pairCode = req.cookies['oauth_pair'];
  res.clearCookie('oauth_state');
  res.clearCookie('oauth_pair');

  if (!code || !state || !savedState || state !== savedState) {
    return res.status(403).json({ error: "Invalid or missing OAuth state" });
  }

  const response = await fetch(`${process.env.DISCORD_API_ENDPOINT}/oauth2/token`, {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID,
      client_secret: process.env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: process.env.DISCORD_REDIRECT_URI,
    }),
    method: "POST",
  })

  if (!response.ok) {
    return res.status(500).json({ error: "Failed to exchange code for token" });
  }

  const tokens = await response.json();

  const userResponse = await fetch(`${process.env.DISCORD_API_ENDPOINT}/users/@me`, {
    headers: {
      "Authorization": `Bearer ${tokens.access_token}`
    }
  });

  if (!userResponse.ok) {
    return res.status(500).json({ error: "Failed to fetch user data" });
  }

  const discordUser = await userResponse.json();

  try {
    const user = await userData.findOne({ authId: discordUser.id });
    if (!user) {
      await userData.create({
        authId: discordUser.id,
        pluginData: {},
      });
    }
  } catch (error) {
    console.error("Database error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }

  if (isValidUserCode(pairCode)) {
    // Ask the user to confirm the code shown in Teams before linking it to
    // their account: without this, anyone could send a victim a login link
    // for a pairing they started and receive the victim's token.
    const pairToken = jwt.sign({ id: discordUser.id, pair: pairCode }, process.env.JWT_SECRET, {
      expiresIn: '5m',
      algorithm: 'HS256',
    });
    res.cookie('pair_user', pairToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: PAIR_COOKIE_PATH,
      maxAge: 5 * 60 * 1000,
    });
    const code = escapeHtml(pairCode);
    return res.send(renderPage('Confirm the login', `
      <h1>Connect Teams to your account?</h1>
      <p>Check that this code is the one shown in Teams:</p>
      <div class="code">${code}</div>
      <form method="POST" action="${PAIR_COOKIE_PATH}/approve">
        <input type="hidden" name="code" value="${code}">
        <button type="submit">Yes, connect</button>
      </form>
      <p class="muted">If you did not start this login from Teams yourself, close this page.</p>`));
  }

  jwt.sign({ id: discordUser.id }, process.env.JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256' }, (err, token) => {
    if (err) {
      console.error("JWT generation error:", err);
      return res.status(500).json({ error: "Failed to generate JWT" });
    }
    res.cookie('token', token, { httpOnly: true, sameSite: "none", secure: true });
    res.json({ message: "Authentication successful" });
  });
})

router.post('/pair/approve', async function (req, res) {
  const { code } = req.body ?? {};
  res.clearCookie('pair_user', { path: PAIR_COOKIE_PATH });

  const expiredPage = renderPage('Login expired', `
    <h1>This login expired</h1>
    <p>Start the login again from Teams.</p>`);

  let payload;
  try {
    payload = jwt.verify(req.cookies['pair_user'], process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(403).send(expiredPage);
  }

  if (!isValidUserCode(code) || payload.pair !== code) {
    return res.status(403).send(expiredPage);
  }

  try {
    const session = await PairingSession.findOneAndUpdate(
      { userCode: code, status: 'pending', expiresAt: { $gt: new Date() } },
      { status: 'approved', authId: payload.id },
    );
    if (!session) {
      return res.status(410).send(expiredPage);
    }
  } catch (error) {
    console.error('Pairing approve error:', error);
    return res.status(500).send(renderPage('Error', `
      <h1>Something went wrong</h1>
      <p>Try again in a moment.</p>`));
  }

  res.send(renderPage('Connected', `
    <h1>You're connected 🎉</h1>
    <p>You can close this tab and go back to Teams.</p>`));
});

module.exports = router;
