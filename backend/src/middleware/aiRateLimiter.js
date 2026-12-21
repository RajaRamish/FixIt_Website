const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const env = require('../config/env');
const AiError = require('../services/ai/aiErrors');
const { AI_ERROR_CODES } = require('../constants/ai');

// Per authenticated user (AI calls cost money, so one account cannot hide behind many IPs
// or share one bucket with a whole office). Must run AFTER `protect`.
const aiLimiter = rateLimit({
  windowMs: env.ai.rateLimitWindowMs,
  limit: env.ai.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `ai-user:${req.user._id}` : ipKeyGenerator(req.ip)),
  handler: (req, res, next) =>
    next(new AiError(429, AI_ERROR_CODES.RATE_LIMITED, 'Too many assistant requests. Please wait a moment and try again')),
});

module.exports = { aiLimiter };
