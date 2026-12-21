const asyncHandler = require('../utils/asyncHandler');
const bookingService = require('../services/bookingService');

// ---- Customer ----------------------------------------------------------------

const create = asyncHandler(async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key') || undefined;
  const { booking, replayed } = await bookingService.createBooking(req.user, req.validated, idempotencyKey);
  res.status(replayed ? 200 : 201).json({
    success: true,
    message: replayed
      ? 'This booking request was already received; returning the existing booking'
      : 'Booking request sent. The provider will review it shortly',
    data: { booking },
  });
});

const listMine = asyncHandler(async (req, res) => {
  const { bookings, pagination } = await bookingService.listMine(req.user, req.validated);
  res.status(200).json({ success: true, data: { bookings }, pagination });
});

const getMine = asyncHandler(async (req, res) => {
  const booking = await bookingService.getMine(req.user, req.validated.id);
  res.status(200).json({ success: true, data: { booking } });
});

const cancelMine = asyncHandler(async (req, res) => {
  const booking = await bookingService.cancelMine(req.user, req.validated.id, req.validated.reason);
  res.status(200).json({ success: true, message: 'Booking cancelled', data: { booking } });
});

// ---- Provider ----------------------------------------------------------------

const listForProvider = asyncHandler(async (req, res) => {
  const { bookings, pagination } = await bookingService.listForProvider(req.user, req.validated);
  res.status(200).json({ success: true, data: { bookings }, pagination });
});

const getForProvider = asyncHandler(async (req, res) => {
  const booking = await bookingService.getForProvider(req.user, req.validated.id);
  res.status(200).json({ success: true, data: { booking } });
});

const updateStatusAsProvider = asyncHandler(async (req, res) => {
  const { id, status, reason } = req.validated;
  const booking = await bookingService.updateStatusAsProvider(req.user, id, { status, reason });
  res.status(200).json({ success: true, message: `Booking marked as ${status}`, data: { booking } });
});

// ---- Admin -------------------------------------------------------------------

const listAdmin = asyncHandler(async (req, res) => {
  const { bookings, pagination } = await bookingService.listAdmin(req.validated);
  res.status(200).json({ success: true, data: { bookings }, pagination });
});

const getAdmin = asyncHandler(async (req, res) => {
  const booking = await bookingService.getAdmin(req.validated.id);
  res.status(200).json({ success: true, data: { booking } });
});

const updateStatusAsAdmin = asyncHandler(async (req, res) => {
  const { id, status, note } = req.validated;
  const booking = await bookingService.updateStatusAsAdmin(req.user, id, { status, note });
  res.status(200).json({ success: true, message: `Booking marked as ${status} (admin action)`, data: { booking } });
});

module.exports = {
  create,
  listMine,
  getMine,
  cancelMine,
  listForProvider,
  getForProvider,
  updateStatusAsProvider,
  listAdmin,
  getAdmin,
  updateStatusAsAdmin,
};
