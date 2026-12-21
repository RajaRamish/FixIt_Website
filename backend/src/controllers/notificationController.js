const asyncHandler = require('../utils/asyncHandler');
const notificationService = require('../services/notificationService');

const list = asyncHandler(async (req, res) => {
  const { notifications, unreadCount, pagination } = await notificationService.list(req.user, req.validated);
  res.status(200).json({ success: true, data: { notifications, unreadCount }, pagination });
});

const unreadCount = asyncHandler(async (req, res) => {
  const count = await notificationService.unreadCount(req.user);
  res.status(200).json({ success: true, data: { unreadCount: count } });
});

const markRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markRead(req.user, req.validated.id);
  res.status(200).json({ success: true, message: 'Notification marked as read', data: { notification } });
});

const markAllRead = asyncHandler(async (req, res) => {
  const { updated } = await notificationService.markAllRead(req.user);
  res.status(200).json({ success: true, message: 'All notifications marked as read', data: { updated } });
});

const remove = asyncHandler(async (req, res) => {
  await notificationService.remove(req.user, req.validated.id);
  res.status(200).json({ success: true, message: 'Notification deleted successfully' });
});

const adminStats = asyncHandler(async (req, res) => {
  const stats = await notificationService.adminStats();
  res.status(200).json({ success: true, data: { stats } });
});

module.exports = { list, unreadCount, markRead, markAllRead, remove, adminStats };
