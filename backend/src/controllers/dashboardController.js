const asyncHandler = require('../utils/asyncHandler');
const dashboardService = require('../services/dashboardService');

const respond = (res, data) => res.status(200).json({ success: true, data });

const overview = asyncHandler(async (req, res) => respond(res, { overview: await dashboardService.getOverview() }));
const bookings = asyncHandler(async (req, res) => respond(res, { analytics: await dashboardService.getBookingAnalytics(req.validated) }));
const providers = asyncHandler(async (req, res) => respond(res, { analytics: await dashboardService.getProviderAnalytics(req.validated) }));
const services = asyncHandler(async (req, res) => respond(res, { analytics: await dashboardService.getServiceAnalytics(req.validated) }));
const reviews = asyncHandler(async (req, res) => respond(res, { analytics: await dashboardService.getReviewAnalytics(req.validated) }));
const recentActivity = asyncHandler(async (req, res) => respond(res, { activity: await dashboardService.getRecentActivity(req.validated) }));

module.exports = { overview, bookings, providers, services, reviews, recentActivity };
