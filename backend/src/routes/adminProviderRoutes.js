const express = require('express');
const providerController = require('../controllers/providerController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../constants/roles');
const {
  idRules,
  verificationRules,
  statusRules,
  adminListRules,
} = require('../validators/providerValidators');

const router = express.Router();

// Every route below requires a valid token AND the admin role (checked before validation).
router.use(protect, authorize(ROLES.ADMIN));

router.get('/', validate(adminListRules), providerController.listAdmin);
router.get('/:id', validate(idRules), providerController.getAdmin);
router.patch('/:id/verification', validate(verificationRules), providerController.setVerification);
router.patch('/:id/status', validate(statusRules), providerController.setStatus);

module.exports = router;
