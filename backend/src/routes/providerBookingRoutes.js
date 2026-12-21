const express = require('express');
const bookingController = require('../controllers/bookingController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const { listRules, idRules, providerStatusRules } = require('../validators/bookingValidators');

const router = express.Router();

// A provider may only send { status, reason } here; everything else is protected.
const PROTECTED_FIELDS = [
  '_id', 'customer', 'provider', 'providerUser', 'service', 'serviceSnapshot', 'agreedPrice',
  'bookingDate', 'preferredTime', 'scheduledAt', 'address', 'city', 'contactName', 'contactPhone',
  'notes', 'customerNotes', 'statusHistory', 'rejectionReason', 'cancellationReason',
  'cancelledBy', 'cancelledByRole', 'createdAt', 'updatedAt',
];

router.use(protect, authorize(ROLES.PROVIDER));

router.get('/', validate(listRules), bookingController.listForProvider);
router.get('/:id', validate(idRules), bookingController.getForProvider);
router.patch('/:id/status', forbidFields(PROTECTED_FIELDS), validate(providerStatusRules), bookingController.updateStatusAsProvider);

module.exports = router;
