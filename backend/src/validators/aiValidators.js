const { body } = require('express-validator');
const { AI_LIMITS } = require('../constants/ai');

const textField = (field, max, { required = true } = {}) => {
  const chain = body(field);
  if (!required) chain.optional();
  return chain
    .isString().withMessage(`${field} must be a string`).bail()
    // Same rule applied to what the model will actually see: no control chars, no <>.
    .customSanitizer((value) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim())
    .isLength({ min: required ? 1 : 0, max }).withMessage(
      required ? `${field} must be between 1 and ${max} characters` : `${field} must be at most ${max} characters`
    );
};

const historyRules = [
  body('history')
    .optional()
    .isArray({ max: AI_LIMITS.HISTORY_MAX_ITEMS })
    .withMessage(`history must be an array of at most ${AI_LIMITS.HISTORY_MAX_ITEMS} items`),
  body('history.*')
    .isObject().withMessage('Each history item must be an object { role, content }')
    .bail()
    .custom((item) => Object.keys(item).every((key) => ['role', 'content'].includes(key)))
    .withMessage('History items may only contain "role" and "content"'),
  body('history.*.role')
    .isIn(['user', 'assistant']).withMessage('history role must be "user" or "assistant"'),
  textField('history.*.content', AI_LIMITS.HISTORY_ITEM_MAX_CHARS),
];

const chatRules = [textField('message', AI_LIMITS.MESSAGE_MAX_CHARS), ...historyRules];

const recommendationRules = [
  textField('problem', AI_LIMITS.MESSAGE_MAX_CHARS),
  body('limit')
    .optional()
    .isInt({ min: 1, max: AI_LIMITS.CANDIDATES_MAX })
    .withMessage(`limit must be a whole number from 1 to ${AI_LIMITS.CANDIDATES_MAX}`)
    .toInt(),
];

module.exports = { chatRules, recommendationRules };
