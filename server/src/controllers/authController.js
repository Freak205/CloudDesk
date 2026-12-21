const bcrypt = require('bcryptjs');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ROLES } = require('../utils/constants');
const {
  COOKIE_NAME,
  signToken,
  verifyToken,
  tokenVersionOf,
  setAuthCookie,
  clearAuthCookie,
} = require('../services/tokenService');

const INVALID_CREDENTIALS = 'Invalid email or password';
// Compared against when the email is unknown so response time does not reveal account existence.
const DUMMY_HASH = bcrypt.hashSync('clouddesk-dummy-password', 10);

const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.validated.body;

  if (await User.exists({ email })) throw AppError.conflict('An account with this email already exists');

  // Role is never taken from the client.
  const user = await User.create({ name, email, password, role: ROLES.ENGINEER });
  setAuthCookie(res, signToken(user._id, { tv: user.tokenVersion }));
  res.status(201).json({ user: user.toJSON() });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.validated.body;

  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw AppError.unauthorized(INVALID_CREDENTIALS);
  }
  if (!(await user.comparePassword(password))) throw AppError.unauthorized(INVALID_CREDENTIALS);
  if (!user.isActive) throw AppError.forbidden('Your account has been deactivated');

  setAuthCookie(res, signToken(user._id, { tv: user.tokenVersion }));
  res.json({ user: user.toJSON() });
});

// Always clears the cookie and answers 200, even with no/invalid/expired cookie. If the cookie holds a
// valid token, the user's tokenVersion is bumped so that token (and every other session of the same
// user) can no longer be replayed. The bump is atomic and only applies if the token is still current.
const logout = asyncHandler(async (req, res) => {
  clearAuthCookie(res);
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    let payload = null;
    try {
      payload = verifyToken(token);
    } catch (_) {
      /* invalid or expired: nothing to revoke */
    }
    if (payload && /^[a-f\d]{24}$/i.test(String(payload.sub))) {
      await User.updateOne(
        { _id: payload.sub, tokenVersion: { $in: tokenVersionOf(payload) === 0 ? [0, null] : [tokenVersionOf(payload)] } },
        { $inc: { tokenVersion: 1 } }
      );
    }
  }
  res.json({ message: 'Logged out' });
});

const me = (req, res) => {
  res.json({ user: req.user.toJSON() });
};

module.exports = { register, login, logout, me };
