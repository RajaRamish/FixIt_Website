const express = require('express');
const bookingController = require('../controllers/bookingController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const { adminListRules, idRules, adminStatusRules } = require('../validators/bookingValidators');

const router = express.Router();

// Admins may only perform the explicit status actions; booking details are never editable.
const PROTECTED_FIELDS = [
  '_id', 'customer', 'provider', 'providerUser', 'service', 'serviceSnapshot', 'agreedPrice',
  'bookingDate', 'preferredTime', 'scheduledAt', 'address', 'city', 'contactName', 'contactPhone',
  'notes', 'customerNotes', 'statusHistory', 'rejectionReason', 'cancellationReason',
  'cancelledBy', 'cancelledByRole', 'createdAt', 'updatedAt',
];

router.use(protect, authorize(ROLES.ADMIN));

router.get('/', validate(adminListRules), bookingController.listAdmin);
router.get('/:id', validate(idRules), bookingController.getAdmin);
router.patch('/:id/status', forbidFields(PROTECTED_FIELDS), validate(adminStatusRules), bookingController.updateStatusAsAdmin);

module.exports = router;
