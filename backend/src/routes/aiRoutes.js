const express = require('express');
const aiController = require('../controllers/aiController');
const { protect, authorize } = require('../middleware/auth');
const { requireAiAvailable } = require('../middleware/aiGuards');
const { aiLimiter } = require('../middleware/aiRateLimiter');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const { chatRules, recommendationRules } = require('../validators/aiValidators');

const router = express.Router();

// Safe availability information only. Public, so the frontend can decide whether to show the widget.
router.get('/status', aiController.getStatus);

// Customers only. Order matters: identity -> role -> AI available -> per-user rate limit -> validation.
// Fields that would try to smuggle in identity, roles or system instructions are refused outright.
const FORBIDDEN_FIELDS = ['system', 'systemPrompt', 'prompt', 'role', 'user', 'userId', 'customerId', 'model', 'tools', 'temperature', 'maxTokens'];
const guard = [protect, authorize(ROLES.CUSTOMER), requireAiAvailable, aiLimiter, forbidFields(FORBIDDEN_FIELDS)];

router.post('/chat', ...guard, validate(chatRules), aiController.chat);
router.post('/recommendations', ...guard, validate(recommendationRules), aiController.recommend);

module.exports = router;
