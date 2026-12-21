const User = require('../models/User');
const { ROLES } = require('../utils/constants');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { COOKIE_NAME, verifyToken, tokenVersionOf } = require('../services/tokenService');

// Verifies the JWT cookie, then loads the CURRENT user from MongoDB.
// Role and active status come from the database, never from the token or the client.
const protect = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw AppError.unauthorized('Authentication required');

  const payload = verifyToken(token); // jwt errors are mapped to 401 by errorHandler
  const user = await User.findById(payload.sub);
  if (!user) throw AppError.unauthorized('Account no longer exists');
  if (!user.isActive) throw AppError.forbidden('Your account has been deactivated');
  // Revoked session (logout, password change, role change, deactivation bump tokenVersion).
  if (tokenVersionOf(payload) !== (user.tokenVersion || 0)) {
    throw AppError.unauthorized('Session is no longer valid. Please log in again.');
  }

  req.user = user;
  next();
});

const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(AppError.unauthorized());
  if (!roles.includes(req.user.role)) return next(AppError.forbidden());
  next();
};

const requireAdmin = requireRole(ROLES.ADMIN);

module.exports = { protect, requireRole, requireAdmin };
