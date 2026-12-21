const { body, param, query } = require('express-validator');
const { REVIEW_STATUS } = require('../constants/reviewStatus');

const NO_HTML_REGEX = /^[^<>]*$/;
const SORTS = ['newest', 'oldest', 'highest', 'lowest'];
const STATUSES = Object.values(REVIEW_STATUS);

const idParam = param('id').isMongoId().withMessage('Invalid ID');

// Rating must be a real JSON number that is a whole number from 1 to 5 ("4", 4.5 and [4] are refused).
const ratingRule = (required) => {
  const chain = body('rating');
  if (!required) chain.optional();
  return chain
    .custom((value) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5)
    .withMessage('rating must be a whole number from 1 to 5');
};

// Review text is optional; when present it must be 3-1000 characters ("" clears it on update).
const commentRule = body('comment')
  .optional()
  .isString().withMessage('comment must be a string')
  .trim()
  .custom((value) => value === '' || (value.length >= 3 && value.length <= 1000))
  .withMessage('comment must be 3-1000 characters')
  .matches(NO_HTML_REGEX).withMessage('comment contains invalid characters');

const createRules = [
  body('bookingId').isString().withMessage('bookingId must be a string').bail().isMongoId().withMessage('bookingId must be a valid booking ID'),
  ratingRule(true),
  commentRule,
];

const updateRules = [idParam, ratingRule(false), commentRule];

const idRules = [idParam];

const paging = [
  query('page').optional().isInt({ min: 1, max: 100000 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be between 1 and 50').toInt(),
  query('rating').optional().isString().withMessage('rating must be a single value').bail()
    .isInt({ min: 1, max: 5 }).withMessage('rating must be between 1 and 5').toInt(),
  query('sort').optional().isString().withMessage('sort must be a single value').bail()
    .isIn(SORTS).withMessage(`sort must be one of: ${SORTS.join(', ')}`),
];

const serviceFilter = query('service').optional().isString().withMessage('service must be a single value').bail()
  .isMongoId().withMessage('service must be a valid ID');

const myListRules = [...paging];
// Public / provider lists.  `service` narrows a provider's reviews to one service.
const providerReviewListRules = [idParam, ...paging, serviceFilter];
const serviceReviewListRules = [idParam, ...paging];
const ownProviderListRules = [...paging, serviceFilter];

const adminListRules = [
  ...paging,
  serviceFilter,
  query('status').optional().isString().withMessage('status must be a single value').bail()
    .isIn(STATUSES).withMessage(`status must be one of: ${STATUSES.join(', ')}`),
  query('provider').optional().isString().withMessage('provider must be a single value').bail()
    .isMongoId().withMessage('provider must be a valid ID'),
  query('customer').optional().isString().withMessage('customer must be a single value').bail()
    .isMongoId().withMessage('customer must be a valid ID'),
  query('q').optional().isString().withMessage('q must be a string').trim()
    .isLength({ max: 60 }).withMessage('q must be at most 60 characters'),
];

const adminStatusRules = [
  idParam,
  body('status').isString().withMessage('status must be a string').bail()
    .isIn(STATUSES).withMessage(`status must be one of: ${STATUSES.join(', ')}`),
  // Hiding needs a note (the reason stays on record); restoring does not.
  body('note').custom((value, { req }) => {
    if (req.body.status !== REVIEW_STATUS.HIDDEN) return true;
    return typeof value === 'string' && value.trim().length >= 3 && value.trim().length <= 500;
  }).withMessage('A note (3-500 characters) is required when hiding a review'),
  body('note')
    .optional()
    .isString().withMessage('note must be a string')
    .trim()
    .matches(NO_HTML_REGEX).withMessage('note contains invalid characters'),
];

module.exports = {
  createRules,
  updateRules,
  idRules,
  myListRules,
  providerReviewListRules,
  serviceReviewListRules,
  ownProviderListRules,
  adminListRules,
  adminStatusRules,
};
