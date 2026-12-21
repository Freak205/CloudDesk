const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const NODE_ENV = process.env.NODE_ENV || 'development';

// TRUST_PROXY: unset/false = off (default). A number = proxy hops to trust ("1" for one hosting proxy).
// "true" is treated as 1 hop: trusting every hop would let clients spoof their IP.
// Any other string (e.g. "loopback") is passed to Express as-is.
function parseTrustProxy(raw) {
  const v = String(raw === undefined ? '' : raw).trim();
  if (!v || /^(false|0|off|no)$/i.test(v)) return false;
  if (/^true$/i.test(v)) return 1;
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  return v;
}

const env = {
  PORT: parseInt(process.env.PORT, 10) || 5000,
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  NODE_ENV,
  // Used only by scripts/seedAdmin.js. No defaults for email/password.
  ADMIN_NAME: process.env.ADMIN_NAME || 'CloudDesk Admin',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
};

// Obvious unfilled template values such as "<replace-with-...>" or "changeme".
const isPlaceholder = (v) => /<[^>]*>|replace[-_ ]?with|changeme/i.test(String(v));

// Fail fast in production if required secrets are missing.
function assertProductionConfig(config = env) {
  if (config.NODE_ENV === 'production') {
    const secret = config.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET must be set in production');
    if (isPlaceholder(secret) || /^your[-_ ]/i.test(secret)) throw new Error('JWT_SECRET is still a placeholder value');
    if (secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
    const uri = config.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI must be set in production');
    if (isPlaceholder(uri) || !/^mongodb(\+srv)?:\/\//i.test(uri)) {
      throw new Error('MONGODB_URI must be a real mongodb:// or mongodb+srv:// connection string');
    }
  }
}

module.exports = { ...env, assertProductionConfig };
