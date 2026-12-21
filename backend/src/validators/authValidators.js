const { body } = require('express-validator');
const { ROLES, PUBLIC_REGISTRATION_ROLES } = require('../constants/roles');

const NAME_REGEX = /^[\p{L}\p{M}0-9 .'-]+$/u;
const PHONE_REGEX = /^(\+92|0)3\d{2}[\s-]?\d{7}$/;
const PHONE_REGEX = /^\+?[0-9][0-9\s-]{8,18}[0-9]$/;
const NO_HTML_REGEX = /^[^<>]*$/;

const passwordRules = (field, label = 'Password') =>
  body(field)
    .isString().withMessage(`${label} must be a string`)
    .isLength({ min: 8, max: 72 }).withMessage(`${label} must be 8-72 characters`)
    .matches(/[A-Za-z]/).withMessage(`${label} must contain at least one letter`)
    .matches(/[0-9]/).withMessage(`${label} must contain at least one number`)
    // bcrypt only uses the first 72 BYTES, so reject longer multi-byte input.
    .custom((value) => Buffer.byteLength(value, 'utf8') <= 72)
    .withMessage(`${label} is too long`);

const nameRule = (optional = false) => {
  const chain = body('name');
  if (optional) chain.optional();
  return chain
    .isString().withMessage('Name must be a string')
    .trim()
    .isLength({ min: 2, max: 60 }).withMessage('Name must be 2-60 characters')
    .matches(NAME_REGEX).withMessage('Name contains invalid characters');
};

const phoneRule = (optional = true) => {
  const chain = body('phone');
  if (optional) chain.optional({ values: 'falsy' });
  return chain
    .isString().withMessage('Phone must be a string')
    .trim()
    .matches(PHONE_REGEX).withMessage('Phone number is not valid');
};

const cityRule = body('city')
  .optional({ values: 'falsy' })
  .isString().withMessage('City must be a string')
  .trim()
  .isLength({ max: 60 }).withMessage('City must be at most 60 characters')
  .matches(NO_HTML_REGEX).withMessage('City contains invalid characters');

const addressRule = body('address')
  .optional({ values: 'falsy' })
  .isString().withMessage('Address must be a string')
  .trim()
  .isLength({ max: 200 }).withMessage('Address must be at most 200 characters')
  .matches(NO_HTML_REGEX).withMessage('Address contains invalid characters');

const registerRules = [
  nameRule(),
  body('email')
    .isString().withMessage('Email must be a string')
    .trim()
    .isLength({ max: 254 }).withMessage('Email is too long')
    .isEmail().withMessage('A valid email is required')
    .toLowerCase(),
  passwordRules('password'),
  // "admin" is deliberately NOT in this list; the service also rejects it explicitly (403).
  body('role')
    .optional()
    .isString().withMessage('Role must be a string')
    .custom((value) => value === ROLES.ADMIN || PUBLIC_REGISTRATION_ROLES.includes(value))
    .withMessage(`Role must be one of: ${PUBLIC_REGISTRATION_ROLES.join(', ')}`),
  // Providers must be reachable by customers, so a phone number is mandatory for them.
  body('phone')
    .if(body('role').equals(ROLES.PROVIDER))
    .notEmpty().withMessage('Phone number is required for service providers'),
  phoneRule(true),
  cityRule,
  addressRule,
];

const loginRules = [
  body('email')
    .isString().withMessage('Email must be a string')
    .trim()
    .isEmail().withMessage('A valid email is required')
    .toLowerCase(),
  body('password')
    .isString().withMessage('Password must be a string')
    .notEmpty().withMessage('Password is required')
    .isLength({ max: 128 }).withMessage('Password is too long'),
];

const updateProfileRules = [
  nameRule(true),
  phoneRule(true),
  cityRule,
  addressRule,
  body('profileImage').optional().isString().trim().isLength({ max: 500 })
    .custom((value) => value === '' || /^https?:\/\/[^\s<>"']+$/i.test(value))
    .withMessage('Profile image must be a valid http(s) URL'),
];

const changePasswordRules = [
  body('currentPassword')
    .isString().withMessage('Current password must be a string')
    .notEmpty().withMessage('Current password is required')
    .isLength({ max: 128 }).withMessage('Current password is too long'),
  passwordRules('newPassword', 'New password'),
];

module.exports = { registerRules, loginRules, updateProfileRules, changePasswordRules, phoneRule };
