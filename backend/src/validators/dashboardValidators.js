const { query } = require('express-validator');
const { BOOKING_STATUS } = require('../constants/bookingStatus');
const { isRealDate } = require('../utils/bookingTime');

const GROUPS = ['day', 'week', 'month'];
const RECENT_TYPES = ['users', 'providers', 'services', 'bookings', 'reviews'];
const STATUSES = Object.values(BOOKING_STATUS);

const single = (name) => query(name).optional().isString().withMessage(`${name} must be a single value`).bail();

const dateRules = [
  single('dateFrom').custom(isRealDate).withMessage('dateFrom must be a real date in the format YYYY-MM-DD'),
  single('dateTo').custom(isRealDate).withMessage('dateTo must be a real date in the format YYYY-MM-DD'),
];

const groupByRule = single('groupBy').isIn(GROUPS).withMessage(`groupBy must be one of: ${GROUPS.join(', ')}`);

const overviewRules = [];

const bookingRules = [
  ...dateRules,
  groupByRule,
  single('status').isIn(STATUSES).withMessage(`status must be one of: ${STATUSES.join(', ')}`),
];

const providerRules = [...dateRules, groupByRule];

const serviceRules = [
  query('limit').optional().isInt({ min: 1, max: 20 }).withMessage('limit must be between 1 and 20').toInt(),
  query('minReviews').optional().isInt({ min: 1, max: 1000 }).withMessage('minReviews must be between 1 and 1000').toInt(),
];

const reviewRules = [...dateRules];

const recentRules = [
  query('page').optional().isInt({ min: 1, max: 100000 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be between 1 and 50').toInt(),
  single('type').isIn(RECENT_TYPES).withMessage(`type must be one of: ${RECENT_TYPES.join(', ')}`),
];

module.exports = { overviewRules, bookingRules, providerRules, serviceRules, reviewRules, recentRules, RECENT_TYPES };
