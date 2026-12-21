const express = require('express');
const categoryController = require('../controllers/categoryController');
const validate = require('../middleware/validate');
const { publicListRules, idRules } = require('../validators/categoryValidators');

const router = express.Router();

// Public: only ACTIVE categories are ever returned here.
router.get('/', validate(publicListRules), categoryController.listPublic);
router.get('/:id', validate(idRules), categoryController.getPublic);

module.exports = router;
