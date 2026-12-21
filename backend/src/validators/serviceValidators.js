const { body, param, query } = require('express-validator');
const slugify = require('../utils/slugify');
const { pageRule, limitRule, searchRule } = require('./categoryValidators');
const { PRICE_TYPES, MAX_ADDITIONAL_IMAGES, MAX_PRICE } = require('../constants/serviceOptions');

const TITLE_REGEX = /^[\p{L}\p{M}0-9 &.,'()/+-]+$/u;
const AREA_MAX = 60;
const NO_HTML_REGEX = /^[^<>]*$/;
const URL_REGEX = /^https?:\/\/[^\s<>"']+$/i;
const PRICE_TYPE_VALUES = Object.values(PRICE_TYPES);

const idRules = [param('id').isMongoId().withMessage('Invalid service ID')];

const titleRule = (required) => {
  const chain = body('title');
  if (!required) chain.optional();
  return chain
    .isString().withMessage('Service title must be a string')
    .trim()
    .isLength({ min: 3, max: 100 }).withMessage('Service title must be 3-100 characters')
    .matches(TITLE_REGEX).withMessage('Service title contains invalid characters')
    .custom((value) => slugify(value).length > 0)
    .withMessage('Service title must contain at least one letter or number (a-z, 0-9)');
};

const descriptionRule = (required) => {
  const chain = body('description');
  if (!required) chain.optional();
  return chain
    .isString().withMessage('Description must be a string')
    .trim()
    .isLength({ min: 10, max: 2000 }).withMessage('Description must be 10-2000 characters')
    .matches(NO_HTML_REGEX).withMessage('Description contains invalid characters');
};

const categoryRule = (required) => {
  const chain = body('category');
  if (!required) chain.optional();
  return chain.isMongoId().withMessage('category must be a valid category ID');
};

// Prices must be real JSON numbers (strings / objects are rejected) with at most 2 decimals.
const basePriceRule = (required) => {
  const chain = body('basePrice');
  if (!required) chain.optional();
  return chain
    .custom((value) => typeof value === 'number' && Number.isFinite(value))
    .withMessage('basePrice must be a number')
    .bail()
    .custom((value) => value >= 0.01 && value <= MAX_PRICE)
    .withMessage(`basePrice must be between 0.01 and ${MAX_PRICE}`)
    .custom((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6)
    .withMessage('basePrice can have at most 2 decimal places');
};

const priceTypeRule = body('priceType')
  .optional()
  .isString().withMessage('priceType must be a string')
  .isIn(PRICE_TYPE_VALUES).withMessage(`priceType must be one of: ${PRICE_TYPE_VALUES.join(', ')}`);

const durationRule = body('estimatedDuration')
  .optional()
  .custom((value) => Number.isInteger(value) && value >= 5 && value <= 10080)
  .withMessage('estimatedDuration must be a whole number of minutes between 5 and 10080');

// An empty string clears the main image on update.
const imageRule = body('image')
  .optional()
  .isString().withMessage('Image must be a string')
  .trim()
  .isLength({ max: 500 }).withMessage('Image URL must be at most 500 characters')
  .custom((value) => value === '' || URL_REGEX.test(value))
  .withMessage('Image must be a valid http(s) URL');

// An empty array clears the additional images on update.
const imagesRules = [
  body('images')
    .optional()
    .isArray({ max: MAX_ADDITIONAL_IMAGES })
    .withMessage(`images must be an array of at most ${MAX_ADDITIONAL_IMAGES} URLs`),
  body('images.*')
    .isString().withMessage('Each image must be a string')
    .trim()
    .isLength({ min: 1, max: 500 }).withMessage('Each image URL must be 1-500 characters')
    .custom((value) => URL_REGEX.test(value))
    .withMessage('Each image must be a valid http(s) URL'),
];

const isActiveBody = (required) => {
  const chain = body('isActive');
  if (!required) chain.optional();
  return chain.isBoolean({ strict: true }).withMessage('isActive must be true or false').toBoolean();
};

const createRules = [
  titleRule(true),
  descriptionRule(true),
  categoryRule(true),
  basePriceRule(true),
  priceTypeRule,
  durationRule,
  imageRule,
  ...imagesRules,
  isActiveBody(false),
];

const updateRules = [
  ...idRules,
  titleRule(false),
  descriptionRule(false),
  categoryRule(false),
  basePriceRule(false),
  priceTypeRule,
  durationRule,
  imageRule,
  ...imagesRules,
  isActiveBody(false),
];

const statusRules = [...idRules, isActiveBody(true)];

// ---- Listing / filtering ----

const priceQuery = (name) =>
  query(name)
    .optional()
    .isFloat({ min: 0, max: MAX_PRICE }).withMessage(`${name} must be a number between 0 and ${MAX_PRICE}`)
    .toFloat();

const priceRangeCheck = query('maxPrice')
  .custom((value, { req }) => {
    const { minPrice } = req.query;
    return !(typeof minPrice === 'number' && typeof value === 'number' && minPrice > value);
  })
  .withMessage('minPrice cannot be greater than maxPrice');

const categoryQuery = query('category').optional().isMongoId().withMessage('Invalid category ID');
const providerQuery = query('provider').optional().isMongoId().withMessage('Invalid provider ID');
const priceTypeQuery = query('priceType')
  .optional()
  .isIn(PRICE_TYPE_VALUES)
  .withMessage(`priceType must be one of: ${PRICE_TYPE_VALUES.join(', ')}`);
const booleanQuery = (name) =>
  query(name).optional().isIn(['true', 'false']).withMessage(`${name} must be "true" or "false"`);

const sortQuery = (allowed) =>
  query('sort').optional().isIn(allowed).withMessage(`sort must be one of: ${allowed.join(', ')}`);

const PUBLIC_SORTS = ['createdAt', '-createdAt', 'basePrice', '-basePrice', 'averageRating', '-averageRating'];
const OWN_SORTS = ['createdAt', '-createdAt', 'basePrice', '-basePrice', 'title', '-title'];
const ADMIN_SORTS = [...OWN_SORTS];

// Repeated parameters (?category=a&category=b) become arrays; reject them outright.
const noRepeatedParams = query()
  .custom((value, { req }) => Object.values(req.query).every((v) => !Array.isArray(v)))
  .withMessage('Query parameters must not be repeated');

const baseFilters = [
  noRepeatedParams,
  pageRule,
  limitRule,
  searchRule,
  categoryQuery,
  priceTypeQuery,
  priceQuery('minPrice'),
  priceQuery('maxPrice'),
  priceRangeCheck,
];

const publicListRules = [
  ...baseFilters,
  providerQuery,
  query('serviceArea')
    .optional()
    .isString().withMessage('serviceArea must be a string')
    .trim()
    .isLength({ min: 1, max: AREA_MAX }).withMessage(`serviceArea must be 1-${AREA_MAX} characters`),
  booleanQuery('isAvailable'),
  sortQuery(PUBLIC_SORTS),
];

const ownListRules = [...baseFilters, booleanQuery('isActive'), sortQuery(OWN_SORTS)];

const adminListRules = [
  ...baseFilters,
  providerQuery,
  booleanQuery('isActive'),
  sortQuery(ADMIN_SORTS),
];

module.exports = {
  idRules,
  createRules,
  updateRules,
  statusRules,
  publicListRules,
  ownListRules,
  adminListRules,
};
