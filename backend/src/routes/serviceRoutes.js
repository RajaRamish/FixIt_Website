const express = require('express');
const serviceController = require('../controllers/serviceController');
const validate = require('../middleware/validate');
const { publicListRules, idRules } = require('../validators/serviceValidators');

const router = express.Router();

// Public: only active services of verified, active providers in active categories.
router.get('/', validate(publicListRules), serviceController.listPublic);
router.get('/:id', validate(idRules), serviceController.getPublic);

module.exports = router;
