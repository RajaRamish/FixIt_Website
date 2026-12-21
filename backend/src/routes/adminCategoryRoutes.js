const express = require('express');
const categoryController = require('../controllers/categoryController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../constants/roles');
const {
  idRules,
  createRules,
  updateRules,
  statusRules,
  adminListRules,
} = require('../validators/categoryValidators');

const router = express.Router();

// Every route below requires a valid token AND the admin role (checked before validation).
router.use(protect, authorize(ROLES.ADMIN));

router.post('/', validate(createRules), categoryController.create);
router.get('/', validate(adminListRules), categoryController.listAdmin);
router.get('/:id', validate(idRules), categoryController.getAdmin);
router.put('/:id', validate(updateRules), categoryController.update);
router.patch('/:id/status', validate(statusRules), categoryController.setStatus);
router.delete('/:id', validate(idRules), categoryController.remove);

module.exports = router;
