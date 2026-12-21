const asyncHandler = require('../utils/asyncHandler');
const aiService = require('../services/ai/aiService');

const getStatus = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: aiService.getStatus() });
});

const chat = asyncHandler(async (req, res) => {
  const { message, history } = req.validated;
  const data = await aiService.chat({ user: req.user, message, history: history || [] });
  res.status(200).json({ success: true, data });
});

const recommend = asyncHandler(async (req, res) => {
  const { problem, limit } = req.validated;
  const data = await aiService.recommend({ user: req.user, problem, limit });
  res.status(200).json({ success: true, data });
});

module.exports = { getStatus, chat, recommend };
