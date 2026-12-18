// The extension runs inside the Teams web app, so its requests come from these
// origins. Authentication uses a Bearer token, not cookies: no credentials are
// allowed cross-origin.
const ALLOWED_ORIGINS = new Set([
  'https://teams.cloud.microsoft',
  'https://teams.microsoft.com',
  'https://teams.live.com',
]);

function cors(req, res, next) {
  const origin = req.headers.origin;
  res.vary('Origin');

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
}

module.exports = cors;
