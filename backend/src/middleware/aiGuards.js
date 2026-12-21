const asyncHandler = require('../utils/asyncHandler');
const aiService = require('../services/ai/aiService');

// 503 (with a clear code) when AI is turned off or not configured. Only /ai/* routes use this,
// so the rest of the marketplace is unaffected.
const requireAiAvailable = asyncHandler(async (req, res, next) => {
  aiService.assertAvailable();
  next();
});

module.exports = { requireAiAvailable };
