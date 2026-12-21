const express = require('express');
const authController = require('../controllers/authController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter, registerLimiter } = require('../middleware/rateLimiter');
const { ROLES } = require('../constants/roles');
const {
  registerRules,
  loginRules,
  updateProfileRules,
  changePasswordRules,
} = require('../validators/authValidators');

const router = express.Router();

// Public
router.post('/register', registerLimiter, validate(registerRules), authController.register);
router.post('/login', authLimiter, validate(loginRules), authController.login);

// Authenticated (any role)
router.get('/me', protect, authController.getMe);
router.put('/me', protect, validate(updateProfileRules), authController.updateMe);
router.put(
  '/change-password',
  protect,
  authLimiter,
  validate(changePasswordRules),
  authController.changePassword
);

// Role-authorization check endpoint. Remove once the real admin routes exist (Module 8).
router.get('/admin-check', protect, authorize(ROLES.ADMIN), (req, res) => {
  res.status(200).json({ success: true, message: 'Admin access confirmed' });
});

module.exports = router;
