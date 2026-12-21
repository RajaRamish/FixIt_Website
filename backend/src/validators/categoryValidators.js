const { body, param, query } = require('express-validator');
const slugify = require('../utils/slugify');

const NAME_REGEX = /^[\p{L}\p{M}0-9 &.,'()/-]+$/u;
const ICON_REGEX = /^[A-Za-z0-9 _-]*$/;
const NO_HTML_REGEX = /^[^<>]*$/;

const idParam = param('id').isMongoId().withMessage('Invalid category ID');

const nameRule = (required) => {
  const chain = body('name');
  if (!required) chain.optional();
  return chain
    .isString().withMessage('Category name must be a string')
    .trim()
    .isLength({ min: 2, max: 50 }).withMessage('Category name must be 2-50 characters')
    .matches(NAME_REGEX).withMessage('Category name contains invalid characters')
    .custom((value) => slugify(value).length > 0)
    .withMessage('Category name must contain at least one letter or number (a-z, 0-9)');
};

// Optional text fields. An empty string is allowed on update to clear the value.
const descriptionRule = body('description')
  .optional()
  .isString().withMessage('Description must be a string')
  .trim()
  .isLength({ max: 500 }).withMessage('Description must be at most 500 characters')
  .matches(NO_HTML_REGEX).withMessage('Description contains invalid characters');

const iconRule = body('icon')
  .optional()
  .isString().withMessage('Icon must be a string')
  .trim()
  .isLength({ max: 50 }).withMessage('Icon must be at most 50 characters')
  .matches(ICON_REGEX).withMessage('Icon may contain only letters, numbers, spaces, "-" and "_"');

const imageRule = body('image')
  .optional()
  .isString().withMessage('Image must be a string')
  .trim()
  .isLength({ max: 500 }).withMessage('Image URL must be at most 500 characters')
  .custom((value) => value === '' || /^https?:\/\/[^\s<>"']+$/i.test(value))
  .withMessage('Image must be a valid http(s) URL');

const pageRule = query('page')
  .optional()
  .isInt({ min: 1, max: 100000 }).withMessage('page must be a positive integer')
  .toInt();

const limitRule = query('limit')
  .optional()
  .isInt({ min: 1, max: 50 }).withMessage('limit must be between 1 and 50')
  .toInt();

const searchRule = query('q')
  .optional()
  .isString().withMessage('q must be a string')
  .trim()
  .isLength({ max: 50 }).withMessage('q must be at most 50 characters');

const sortRule = query('sort')
  .optional()
  .isIn(['name', '-name', 'createdAt', '-createdAt'])
  .withMessage('sort must be one of: name, -name, createdAt, -createdAt');

const idRules = [idParam];

const createRules = [nameRule(true), descriptionRule, iconRule, imageRule];

const updateRules = [idParam, nameRule(false), descriptionRule, iconRule, imageRule];

const statusRules = [
  idParam,
  body('isActive')
    .isBoolean({ strict: true }).withMessage('isActive must be true or false')
    .toBoolean(),
];

const publicListRules = [pageRule, limitRule, searchRule, sortRule];

const adminListRules = [
  ...publicListRules,
  query('isActive').optional().isIn(['true', 'false']).withMessage('isActive must be "true" or "false"'),
];

module.exports = {
  idRules,
  createRules,
  updateRules,
  statusRules,
  publicListRules,
  adminListRules,
  // Shared with other modules (e.g. providers)
  pageRule,
  limitRule,
  searchRule,
};
