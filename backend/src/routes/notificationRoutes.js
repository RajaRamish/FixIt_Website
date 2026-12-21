const express = require('express');
const notificationController = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idRules, listRules } = require('../validators/notificationValidators');

const router = express.Router();

// Any logged-in user (customer, provider or admin) sees ONLY their own notifications:
// the service always filters by req.user, never by an id from the client.
router.use(protect);

router.get('/', validate(listRules), notificationController.list);
router.get('/unread-count', notificationController.unreadCount);
router.patch('/read-all', notificationController.markAllRead); // before "/:id/read"
router.patch('/:id/read', validate(idRules), notificationController.markRead);
router.delete('/:id', validate(idRules), notificationController.remove);

module.exports = router;
