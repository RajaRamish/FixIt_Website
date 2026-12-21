const express = require('express');
const notificationController = require('../controllers/notificationController');
const { protect, authorize } = require('../middleware/auth');
const { ROLES } = require('../constants/roles');

const router = express.Router();

// System statistics only. There is deliberately NO admin route that lists, reads or deletes
// another user's notifications (their titles / messages are private).
router.use(protect, authorize(ROLES.ADMIN));

router.get('/stats', notificationController.adminStats);

module.exports = router;
