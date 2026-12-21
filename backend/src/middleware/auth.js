const mongoose = require('mongoose');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/token');

// Verifies the Bearer token, loads the CURRENT user from the database and attaches it
// to req.user. Authorization is never decided by anything the client sends.
const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    throw new ApiError(401, 'Authentication required. Send "Authorization: Bearer <token>"');
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (error) {
    throw new ApiError(
      401,
      error.name === 'TokenExpiredError'
        ? 'Token has expired, please log in again'
        : 'Invalid authentication token'
    );
  }

  if (!mongoose.isValidObjectId(decoded.sub)) {
    throw new ApiError(401, 'Invalid authentication token');
  }

  const user = await User.findById(decoded.sub);
  if (!user) throw new ApiError(401, 'The account for this token no longer exists');
  if (!user.isActive) throw new ApiError(403, 'This account has been deactivated');
  if (user.changedPasswordAfter(decoded.iat)) {
    throw new ApiError(401, 'Password was changed recently, please log in again');
  }

  req.user = user;
  next();
});

// Usage: router.get('/x', protect, authorize(ROLES.ADMIN), handler)
const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required'));
  if (!allowedRoles.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to perform this action'));
  }
  return next();
};

module.exports = { protect, authorize };
