const express = require('express');
const providerController = require('../controllers/providerController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const {
  createProfileRules,
  updateProfileRules,
  availabilityRules,
} = require('../validators/providerValidators');

const router = express.Router();

// Fields that only the system / admins may change. Sending them is an explicit 403.
const PROTECTED_FIELDS = [
  'user',
  'role',
  'verificationStatus',
  'verificationNote',
  'verifiedAt',
  'isActive',
  'averageRating',
  'totalReviews',
];

// Every route requires a valid token AND the provider role (checked before validation).
router.use(protect, authorize(ROLES.PROVIDER));

router.post('/profile', forbidFields(PROTECTED_FIELDS), validate(createProfileRules), providerController.createProfile);
router.get('/me', providerController.getMyProfile);
router.put('/me', forbidFields(PROTECTED_FIELDS), validate(updateProfileRules), providerController.updateMyProfile);
router.patch(
  '/me/availability',
  forbidFields(PROTECTED_FIELDS),
  validate(availabilityRules),
  providerController.updateMyAvailability
);

module.exports = router;
