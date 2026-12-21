const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const buildLimiter = ({ windowMs, limit, message, skipSuccessfulRequests = false }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (req, res, next) => next(new ApiError(429, message)),
  });

// Applied to the whole API.
const generalLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: env.rateLimitMax,
  message: 'Too many requests, please try again later',
});

// Login / change-password: only FAILED attempts count (brute-force protection).
const authLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: env.authRateLimitMax,
  skipSuccessfulRequests: true,
  message: 'Too many failed attempts, please try again in 15 minutes',
});

// Registration: every attempt counts (account-spam protection).
const registerLimiter = buildLimiter({
  windowMs: 60 * 60 * 1000,
  limit: env.registerRateLimitMax,
  message: 'Too many registration attempts, please try again later',
});

module.exports = { generalLimiter, authLimiter, registerLimiter };
