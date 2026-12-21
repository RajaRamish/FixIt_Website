const express = require('express');
const reviewController = require('../controllers/reviewController');
const validate = require('../middleware/validate');
const { providerReviewListRules } = require('../validators/reviewValidators');

const router = express.Router();

// Public. Mounted at /providers BEFORE the (authenticated) provider router.
router.get('/:id/reviews', validate(providerReviewListRules), reviewController.listForProvider);

module.exports = router;
