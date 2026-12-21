const express = require('express');
const env = require('../config/env');
const authRoutes = require('./authRoutes');
const categoryRoutes = require('./categoryRoutes');
const adminCategoryRoutes = require('./adminCategoryRoutes');
const providerRoutes = require('./providerRoutes');
const adminProviderRoutes = require('./adminProviderRoutes');
const providerServiceRoutes = require('./providerServiceRoutes');
const serviceRoutes = require('./serviceRoutes');
const adminServiceRoutes = require('./adminServiceRoutes');
const bookingRoutes = require('./bookingRoutes');
const providerBookingRoutes = require('./providerBookingRoutes');
const adminBookingRoutes = require('./adminBookingRoutes');
const reviewRoutes = require('./reviewRoutes');
const publicProviderReviewRoutes = require('./publicProviderReviewRoutes');
const providerReviewRoutes = require('./providerReviewRoutes');
const serviceReviewRoutes = require('./serviceReviewRoutes');
const adminReviewRoutes = require('./adminReviewRoutes');
const notificationRoutes = require('./notificationRoutes');
const adminNotificationRoutes = require('./adminNotificationRoutes');
const adminDashboardRoutes = require('./adminDashboardRoutes');
const aiRoutes = require('./aiRoutes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'FixIt API is running',
    environment: env.nodeEnv,
  });
});

router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/admin/categories', adminCategoryRoutes);
// More specific path first so /providers/services is handled by its own router.
router.use('/providers/services', providerServiceRoutes);
router.use('/providers/bookings', providerBookingRoutes);
router.use('/providers/reviews', providerReviewRoutes);
// Public "/providers/:id/reviews" must come BEFORE the authenticated provider router.
router.use('/providers', publicProviderReviewRoutes);
router.use('/providers', providerRoutes);
router.use('/admin/providers', adminProviderRoutes);
router.use('/services', serviceReviewRoutes); // "/services/:id/reviews"
router.use('/services', serviceRoutes);
router.use('/admin/services', adminServiceRoutes);
router.use('/bookings', bookingRoutes);
router.use('/admin/bookings', adminBookingRoutes);
router.use('/reviews', reviewRoutes);
router.use('/admin/reviews', adminReviewRoutes);
router.use('/notifications', notificationRoutes);
router.use('/admin/notifications', adminNotificationRoutes);
router.use('/admin/dashboard', adminDashboardRoutes);
router.use('/ai', aiRoutes);

module.exports = router;
