const express = require('express');
const serviceController = require('../controllers/serviceController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const forbidFields = require('../middleware/forbidFields');
const { ROLES } = require('../constants/roles');
const {
  idRules,
  createRules,
  updateRules,
  statusRules,
  ownListRules,
} = require('../validators/serviceValidators');

const router = express.Router();

// Ownership / system fields can never be sent by a provider (explicit 403).
const PROTECTED_FIELDS = ['provider', 'providerId', 'user', 'slug', '_id', 'createdAt', 'updatedAt', 'averageRating', 'totalReviews'];

// Every route requires a valid token AND the provider role (checked before validation).
router.use(protect, authorize(ROLES.PROVIDER));

router.post('/', forbidFields(PROTECTED_FIELDS), validate(createRules), serviceController.create);
router.get('/', validate(ownListRules), serviceController.listOwn);
router.get('/:id', validate(idRules), serviceController.getOwn);
router.put('/:id', forbidFields(PROTECTED_FIELDS), validate(updateRules), serviceController.updateOwn);
router.patch('/:id/status', forbidFields(PROTECTED_FIELDS), validate(statusRules), serviceController.setOwnStatus);
router.delete('/:id', validate(idRules), serviceController.removeOwn);

module.exports = router;
