const { param, query } = require('express-validator');
const { NOTIFICATION_TYPES } = require('../constants/notificationTypes');

const TYPES = Object.values(NOTIFICATION_TYPES);

const idRules = [param('id').isMongoId().withMessage('Invalid notification ID')];

const listRules = [
  query('page').optional().isInt({ min: 1, max: 100000 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be between 1 and 50').toInt(),
  query('isRead').optional().isString().withMessage('isRead must be a single value').bail()
    .isIn(['true', 'false']).withMessage('isRead must be true or false'),
  query('type').optional().isString().withMessage('type must be a single value').bail()
    .isIn(TYPES).withMessage(`type must be one of: ${TYPES.join(', ')}`),
];

module.exports = { idRules, listRules };
