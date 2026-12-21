const { body, param, query, header } = require('express-validator');
const { BOOKING_STATUS } = require('../constants/bookingStatus');
const { isRealDate, isValidTime } = require('../utils/bookingTime');

const PHONE_REGEX = /^(\+92|0)3\d{2}[\s-]?\d{7}$/;
const PHONE_REGEX = /^\+?[0-9][0-9\s-]{8,18}[0-9]$/;
const NAME_REGEX = /^[\p{L}\p{M}0-9 .'-]+$/u;
const NO_HTML_REGEX = /^[^<>]*$/;

const STATUSES = Object.values(BOOKING_STATUS);

const idParam = param('id').isMongoId().withMessage('Invalid booking ID');

// A reason / note: 3-500 chars, no HTML.
const reasonField = (field, { required }) => {
  const chain = body(field);
  if (!required) chain.optional({ values: 'falsy' });
  return chain
    .isString().withMessage(`${field} must be a string`)
    .trim()
    .isLength({ min: 3, max: 500 }).withMessage(`${field} must be 3-500 characters`)
    .matches(NO_HTML_REGEX).withMessage(`${field} contains invalid characters`);
};

// ---- Customer ----------------------------------------------------------------

const createRules = [
  body('serviceId').isString().withMessage('serviceId must be a string').bail().isMongoId().withMessage('serviceId must be a valid service ID'),
  body('bookingDate')
    .isString().withMessage('bookingDate must be a string (YYYY-MM-DD)')
    .custom(isRealDate).withMessage('bookingDate must be a real date in the format YYYY-MM-DD'),
  body('preferredTime')
    .isString().withMessage('preferredTime must be a string (HH:mm)')
    .custom(isValidTime).withMessage('preferredTime must be a 24-hour time in the format HH:mm'),
  body('address')
    .isString().withMessage('address must be a string')
    .trim()
    .isLength({ min: 5, max: 200 }).withMessage('address must be 5-200 characters')
    .matches(NO_HTML_REGEX).withMessage('address contains invalid characters'),
  body('city')
    .isString().withMessage('city must be a string')
    .trim()
    .isLength({ min: 2, max: 60 }).withMessage('city must be 2-60 characters')
    .matches(NO_HTML_REGEX).withMessage('city contains invalid characters'),
  body('contactName')
    .optional()
    .isString().withMessage('contactName must be a string')
    .trim()
    .isLength({ min: 2, max: 60 }).withMessage('contactName must be 2-60 characters')
    .matches(NAME_REGEX).withMessage('contactName contains invalid characters'),
  body('contactPhone')
    .optional()
    .isString().withMessage('contactPhone must be a string')
    .trim()
    .matches(PHONE_REGEX).withMessage('contactPhone is not a valid phone number'),
  body('notes')
    .optional()
    .isString().withMessage('notes must be a string')
    .trim()
    .isLength({ max: 500 }).withMessage('notes must be at most 500 characters')
    .matches(NO_HTML_REGEX).withMessage('notes contain invalid characters'),
  header('idempotency-key')
    .optional()
    .matches(/^[A-Za-z0-9_-]{8,64}$/)
    .withMessage('Idempotency-Key must be 8-64 characters: letters, numbers, "-" or "_"'),
];

const cancelRules = [idParam, reasonField('reason', { required: false })];

// ---- Provider ----------------------------------------------------------------

const PROVIDER_STATUSES = [
  BOOKING_STATUS.ACCEPTED,
  BOOKING_STATUS.REJECTED,
  BOOKING_STATUS.IN_PROGRESS,
  BOOKING_STATUS.COMPLETED,
  BOOKING_STATUS.CANCELLED,
];

const providerStatusRules = [
  idParam,
  body('status').isString().withMessage('status must be a string').bail().isIn(PROVIDER_STATUSES).withMessage(`status must be one of: ${PROVIDER_STATUSES.join(', ')}`),
  // The reason is mandatory when rejecting or cancelling, so the customer knows why.
  body('reason').custom((value, { req }) => {
    const needsReason = [BOOKING_STATUS.REJECTED, BOOKING_STATUS.CANCELLED].includes(req.body.status);
    if (!needsReason) return true;
    return typeof value === 'string' && value.trim().length >= 3 && value.trim().length <= 500;
  }).withMessage('A reason (3-500 characters) is required when rejecting or cancelling a booking'),
  body('reason')
    .optional()
    .isString().withMessage('reason must be a string')
    .trim()
    .matches(NO_HTML_REGEX).withMessage('reason contains invalid characters'),
];

// ---- Admin -------------------------------------------------------------------

const ADMIN_STATUSES = [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.COMPLETED];

const adminStatusRules = [
  idParam,
  body('status').isString().withMessage('status must be a string').bail().isIn(ADMIN_STATUSES).withMessage(`status must be one of: ${ADMIN_STATUSES.join(', ')}`),
  reasonField('note', { required: true }),
];

// ---- Lists -------------------------------------------------------------------

const dateQuery = (name) =>
  query(name).optional().isString().withMessage(`${name} must be a single value`).bail().custom(isRealDate).withMessage(`${name} must be a real date in the format YYYY-MM-DD`);

const SORTS = ['-createdAt', 'createdAt', '-bookingDate', 'bookingDate', '-scheduledAt', 'scheduledAt'];

const listRules = [
  query('page').optional().isInt({ min: 1, max: 100000 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be between 1 and 50').toInt(),
  query('status').optional().isString().withMessage('status must be a single value').bail().isIn(STATUSES).withMessage(`status must be one of: ${STATUSES.join(', ')}`),
  dateQuery('dateFrom'),
  dateQuery('dateTo'),
  query('dateTo').custom((value, { req }) => !req.query.dateFrom || !value || req.query.dateFrom <= value)
    .withMessage('dateFrom must not be after dateTo'),
  query('sort').optional().isString().withMessage('sort must be a single value').bail().isIn(SORTS).withMessage(`sort must be one of: ${SORTS.join(', ')}`),
];

const adminListRules = [
  ...listRules,
  query('customer').optional().isString().withMessage('customer must be a single value').bail().isMongoId().withMessage('customer must be a valid ID'),
  query('provider').optional().isString().withMessage('provider must be a single value').bail().isMongoId().withMessage('provider must be a valid ID'),
  query('service').optional().isString().withMessage('service must be a single value').bail().isMongoId().withMessage('service must be a valid ID'),
  query('q').optional().isString().withMessage('q must be a string').trim()
    .isLength({ max: 60 }).withMessage('q must be at most 60 characters'),
];

const idRules = [idParam];

module.exports = {
  createRules,
  cancelRules,
  providerStatusRules,
  adminStatusRules,
  listRules,
  adminListRules,
  idRules,
};
