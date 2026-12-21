const { rateLimit } = require('express-rate-limit');
const { NODE_ENV } = require('../config/env');

const tooMany = (message) => (_req, res) => res.status(429).json({ success: false, message });

// Factory so tests can build a non-skipped limiter. Real limiters skip under NODE_ENV=test
// so feature suites stay deterministic.
function makeLimiter({
  windowMs = 15 * 60 * 1000,
  limit,
  skip = () => NODE_ENV === 'test',
  message = 'Too many attempts. Please try again later.',
} = {}) {
  return rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, skip, handler: tooMany(message) });
}

// Brute-force protection for credential endpoints.
const authLimiter = makeLimiter({ limit: 20 });
// Limits password-guessing through the profile endpoint with a stolen/shared session.
const profileLimiter = makeLimiter({ limit: 10 });

module.exports = { authLimiter, profileLimiter, makeLimiter };
