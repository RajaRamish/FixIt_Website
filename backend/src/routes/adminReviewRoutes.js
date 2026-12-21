const express = require('express');
const reviewController = require('../controllers/reviewController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const { adminListRules, adminStatusRules, idRules } = require('../validators/reviewValidators');

const router = express.Router();

// Admins moderate (hide / restore / delete). They can never edit a review's rating or text.
const CONTENT_FIELDS = [
  'rating', 'comment', 'customer', 'provider', 'service', 'booking', 'serviceTitle',
  'moderatedBy', 'moderatedAt', 'editedAt', 'averageRating', 'totalReviews',
];

router.use(protect, authorize(ROLES.ADMIN));

router.get('/', validate(adminListRules), reviewController.listAdmin);
router.patch('/:id/status', forbidFields(CONTENT_FIELDS), validate(adminStatusRules), reviewController.setStatus);
router.delete('/:id', validate(idRules), reviewController.removeAdmin);

module.exports = router;
