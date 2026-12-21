const express = require('express');
const reviewController = require('../controllers/reviewController');
const validate = require('../middleware/validate');
const { serviceReviewListRules } = require('../validators/reviewValidators');

const router = express.Router();

// Public: reviews of a publicly visible service.
router.get('/:id/reviews', validate(serviceReviewListRules), reviewController.listForService);

module.exports = router;
