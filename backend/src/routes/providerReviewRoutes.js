const express = require('express');
const reviewController = require('../controllers/reviewController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../constants/roles');
const { ownProviderListRules } = require('../validators/reviewValidators');

const router = express.Router();

// Read-only for providers: there is no route that lets a provider change or delete a review.
router.use(protect, authorize(ROLES.PROVIDER));

router.get('/', validate(ownProviderListRules), reviewController.listForOwnProvider);

module.exports = router;
