const express = require('express');
const bookingController = require('../controllers/bookingController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const { createRules, cancelRules, listRules, idRules } = require('../validators/bookingValidators');

const router = express.Router();

// Fields only the system may set. Sending one is an explicit 403 (not silently ignored).
const PROTECTED_FIELDS = [
  '_id', 'customer', 'provider', 'providerUser', 'service', 'serviceSnapshot', 'agreedPrice',
  'scheduledAt', 'status', 'statusHistory', 'rejectionReason', 'cancellationReason',
  'cancelledBy', 'cancelledByRole', 'duplicateKey', 'idempotencyKey', 'requestFingerprint',
  'createdAt', 'updatedAt',
];

// Customers only. (Providers and admins have their own endpoints.)
router.use(protect, authorize(ROLES.CUSTOMER));

router.post('/', forbidFields(PROTECTED_FIELDS), validate(createRules), bookingController.create);
router.get('/my', validate(listRules), bookingController.listMine); // before "/:id"
router.get('/:id', validate(idRules), bookingController.getMine);
router.patch('/:id/cancel', forbidFields([...PROTECTED_FIELDS, 'bookingDate', 'preferredTime', 'address']), validate(cancelRules), bookingController.cancelMine);

module.exports = router;
