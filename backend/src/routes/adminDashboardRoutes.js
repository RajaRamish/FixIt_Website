const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../constants/roles');
const rules = require('../validators/dashboardValidators');

const router = express.Router();

// Every dashboard route requires a valid token AND the admin role (checked before validation).
router.use(protect, authorize(ROLES.ADMIN));

router.get('/overview', validate(rules.overviewRules), dashboardController.overview);
router.get('/bookings', validate(rules.bookingRules), dashboardController.bookings);
router.get('/providers', validate(rules.providerRules), dashboardController.providers);
router.get('/services', validate(rules.serviceRules), dashboardController.services);
router.get('/reviews', validate(rules.reviewRules), dashboardController.reviews);
router.get('/recent-activity', validate(rules.recentRules), dashboardController.recentActivity);

module.exports = router;
