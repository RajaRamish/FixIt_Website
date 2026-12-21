const express = require('express');
const serviceController = require('../controllers/serviceController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../constants/roles');
const { idRules, statusRules, adminListRules } = require('../validators/serviceValidators');

const router = express.Router();

// Every route below requires a valid token AND the admin role (checked before validation).
router.use(protect, authorize(ROLES.ADMIN));

router.get('/', validate(adminListRules), serviceController.listAdmin);
router.get('/:id', validate(idRules), serviceController.getAdmin);
router.patch('/:id/status', validate(statusRules), serviceController.setAdminStatus);
router.delete('/:id', validate(idRules), serviceController.removeAdmin);

module.exports = router;
