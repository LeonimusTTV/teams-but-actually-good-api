const crypto = require('crypto');

// No 0/O, 1/I/L: the code is read by the user to compare it with Teams
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const USER_CODE_REGEX = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;
const PAIRING_ID_REGEX = /^[a-f0-9]{64}$/;

const PAIRING_TTL_SECONDS = 10 * 60;
const POLL_INTERVAL_SECONDS = 5;
const SYNC_TOKEN_EXPIRES_IN = '7d';

function generateUserCode() {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function generatePairingId() {
  return crypto.randomBytes(32).toString('hex');
}

function hashPairingId(pairingId) {
  return crypto.createHash('sha256').update(pairingId).digest('hex');
}

function isValidUserCode(code) {
  return typeof code === 'string' && USER_CODE_REGEX.test(code);
}

function isValidPairingId(pairingId) {
  return typeof pairingId === 'string' && PAIRING_ID_REGEX.test(pairingId);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Minimal page shown in the browser tab during the login.
 * No script: helmet's default CSP blocks inline scripts. `body` must already
 * be escaped.
 */
function renderPage(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Teams but (actually) good</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #e3e8ec; color: #141414; display: grid; place-items: center; min-height: 100vh; margin: 0; }
  main { background: #fff; border-radius: 16px; padding: 32px; max-width: 420px; box-shadow: 0 6px 14px -4px rgba(20,20,20,.28); text-align: center; }
  h1 { font-size: 20px; margin: 0 0 12px; }
  p { line-height: 1.5; color: #3c434a; }
  .code { font-family: ui-monospace, monospace; font-size: 28px; font-weight: 800; letter-spacing: .1em; background: #c8f03c; border-radius: 10px; padding: 8px 14px; display: inline-block; margin: 8px 0 16px; }
  button { background: #2a3cff; color: #fff; border: 0; border-radius: 999px; padding: 10px 22px; font-size: 15px; font-weight: 700; cursor: pointer; }
  .muted { font-size: 13px; color: #8b98a4; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

module.exports = {
  PAIRING_TTL_SECONDS,
  POLL_INTERVAL_SECONDS,
  SYNC_TOKEN_EXPIRES_IN,
  generateUserCode,
  generatePairingId,
  hashPairingId,
  isValidUserCode,
  isValidPairingId,
  escapeHtml,
  renderPage,
};
