const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES_IN, NODE_ENV } = require('../config/env');

const COOKIE_NAME = 'clouddesk_token';

function getSecret() {
  if (!JWT_SECRET) throw new Error('JWT_SECRET is not configured');
  return JWT_SECRET;
}

// "7d" | "12h" | "30m" | "3600" -> milliseconds (cookie maxAge must match the token lifetime)
function durationToMs(value) {
  const m = /^(\d+)\s*([smhd]?)$/.exec(String(value).trim());
  if (!m) return 7 * 24 * 60 * 60 * 1000;
  const mult = { '': 1000, s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]];
  return Number(m[1]) * mult;
}

// The token carries the user id (`sub`) and the user's session version (`tv`). Role/active state
// are always re-read from MongoDB. Pass `{ tv }` in options (defaults to 0); other options go to jwt.sign.
function signToken(userId, { tv = 0, ...options } = {}) {
  return jwt.sign({ sub: String(userId), tv }, getSecret(), {
    algorithm: 'HS256',
    expiresIn: JWT_EXPIRES_IN,
    ...options,
  });
}

function verifyToken(token) {
  return jwt.verify(token, getSecret(), { algorithms: ['HS256'] });
}

// Tokens issued before versioning have no `tv`; they count as version 0.
const tokenVersionOf = (payload) => (Number.isInteger(payload && payload.tv) ? payload.tv : 0);

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: NODE_ENV === 'production',
    path: '/',
  };
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: durationToMs(JWT_EXPIRES_IN) });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

module.exports = { COOKIE_NAME, signToken, verifyToken, setAuthCookie, clearAuthCookie, durationToMs, tokenVersionOf };
