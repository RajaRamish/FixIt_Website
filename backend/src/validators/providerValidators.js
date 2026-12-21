const { body, param, query } = require('express-validator');
const { phoneRule } = require('./authValidators');
const { pageRule, limitRule, searchRule } = require('./categoryValidators');
const { VERIFICATION_STATUS, ADMIN_SETTABLE_VERIFICATION } = require('../constants/providerStatus');

const NAME_REGEX = /^[\p{L}\p{M}0-9 &.,'()/-]+$/u;
const AREA_REGEX = /^[\p{L}\p{M}0-9 .,'()/-]+$/u;
const NO_HTML_REGEX = /^[^<>]*$/;

const idRules = [param('id').isMongoId().withMessage('Invalid provider ID')];

const businessNameRule = (required) => {
  const chain = body('businessName');
  if (!required) chain.optional();
  return chain
    .isString().withMessage('Business name must be a string')
    .trim()
    .isLength({ min: 2, max: 100 }).withMessage('Business name must be 2-100 characters')
    .matches(NAME_REGEX).withMessage('Business name contains invalid characters');
};

// Empty string is allowed so a provider can clear the value on update.
const bioRule = body('bio')
  .optional()
  .isString().withMessage('Bio must be a string')
  .trim()
  .isLength({ max: 1000 }).withMessage('Bio must be at most 1000 characters')
  .matches(NO_HTML_REGEX).withMessage('Bio contains invalid characters');

const profileImageRule = body('profileImage')
  .optional()
  .isString().withMessage('Profile image must be a string')
  .trim()
  .isLength({ max: 500 }).withMessage('Profile image URL must be at most 500 characters')
  .custom((value) => value === '' || /^https?:\/\/[^\s<>"']+$/i.test(value))
  .withMessage('Profile image must be a valid http(s) URL');

const serviceAreasRules = (required) => {
  const array = body('serviceAreas');
  if (!required) array.optional();
  return [
    array.isArray({ min: 1, max: 10 }).withMessage('serviceAreas must be an array of 1-10 areas'),
    body('serviceAreas.*')
      .isString().withMessage('Each service area must be a string')
      .trim()
      .isLength({ min: 2, max: 60 }).withMessage('Each service area must be 2-60 characters')
      .matches(AREA_REGEX).withMessage('Service area contains invalid characters'),
  ];
};

const categoriesRules = (required) => {
  const array = body('categories');
  if (!required) array.optional();
  return [
    array.isArray({ min: 1, max: 10 }).withMessage('categories must be an array of 1-10 category IDs'),
    body('categories.*').isMongoId().withMessage('Each category must be a valid ID'),
  ];
};

const experienceRule = body('experienceYears')
  .optional()
  .isInt({ min: 0, max: 60 }).withMessage('experienceYears must be a whole number between 0 and 60')
  .toInt();

const availabilityFlagRule = (required) => {
  const chain = body('isAvailable');
  if (!required) chain.optional();
  return chain.isBoolean({ strict: true }).withMessage('isAvailable must be true or false').toBoolean();
};

const createProfileRules = [
  businessNameRule(true),
  bioRule,
  phoneRule(true), // optional: falls back to the phone number given at registration
  profileImageRule,
  ...serviceAreasRules(true),
  ...categoriesRules(true),
  experienceRule,
  availabilityFlagRule(false),
];

const updateProfileRules = [
  businessNameRule(false),
  bioRule,
  phoneRule(true),
  profileImageRule,
  ...serviceAreasRules(false),
  ...categoriesRules(false),
  experienceRule,
  availabilityFlagRule(false),
];

const availabilityRules = [availabilityFlagRule(true)];

// ---- Admin ----

const verificationRules = [
  ...idRules,
  body('verificationStatus')
    .isString().withMessage('verificationStatus must be a string')
    .isIn(ADMIN_SETTABLE_VERIFICATION)
    .withMessage(`verificationStatus must be one of: ${ADMIN_SETTABLE_VERIFICATION.join(', ')}`),
  body('note')
    .if(body('verificationStatus').equals(VERIFICATION_STATUS.REJECTED))
    .isString().withMessage('A reason is required when rejecting a provider')
    .trim()
    .notEmpty().withMessage('A reason is required when rejecting a provider'),
  body('note')
    .optional({ values: 'falsy' })
    .isString().withMessage('note must be a string')
    .trim()
    .isLength({ max: 500 }).withMessage('note must be at most 500 characters')
    .matches(NO_HTML_REGEX).withMessage('note contains invalid characters'),
];

const statusRules = [
  ...idRules,
  body('isActive').isBoolean({ strict: true }).withMessage('isActive must be true or false').toBoolean(),
];

const booleanQuery = (name) =>
  query(name).optional().isIn(['true', 'false']).withMessage(`${name} must be "true" or "false"`);

const adminListRules = [
  pageRule,
  limitRule,
  searchRule,
  query('verificationStatus')
    .optional()
    .isIn(Object.values(VERIFICATION_STATUS))
    .withMessage(`verificationStatus must be one of: ${Object.values(VERIFICATION_STATUS).join(', ')}`),
  booleanQuery('isAvailable'),
  booleanQuery('isActive'),
  query('category').optional().isMongoId().withMessage('Invalid category ID'),
  query('sort')
    .optional()
    .isIn(['createdAt', '-createdAt', 'businessName', '-businessName', 'averageRating', '-averageRating', 'experienceYears', '-experienceYears'])
    .withMessage('Invalid sort value'),
];

module.exports = {
  idRules,
  createProfileRules,
  updateProfileRules,
  availabilityRules,
  verificationRules,
  statusRules,
  adminListRules,
};
