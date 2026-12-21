const express = require('express');
const reviewController = require('../controllers/reviewController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const { createRules, updateRules, idRules, myListRules } = require('../validators/reviewValidators');

const router = express.Router();

// Ratings, ownership and moderation data can never come from a customer (explicit 403).
const PROTECTED_FIELDS = [
  '_id', 'customer', 'provider', 'service', 'serviceTitle', 'status', 'moderationNote',
  'moderatedBy', 'moderatedAt', 'editedAt', 'averageRating', 'totalReviews', 'createdAt', 'updatedAt',
];

// Customers only: providers and admins can never write reviews.
router.use(protect, authorize(ROLES.CUSTOMER));

router.post('/', forbidFields(PROTECTED_FIELDS), validate(createRules), reviewController.create);
router.get('/my', validate(myListRules), reviewController.listMine); // before "/:id"
// The booking of an existing review cannot be changed.
router.put('/:id', forbidFields([...PROTECTED_FIELDS, 'booking', 'bookingId']), validate(updateRules), reviewController.update);
router.delete('/:id', validate(idRules), reviewController.remove);

module.exports = router;
