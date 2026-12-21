const asyncHandler = require('../utils/asyncHandler');
const reviewService = require('../services/reviewService');

// ---- Customer ----------------------------------------------------------------

const create = asyncHandler(async (req, res) => {
  const review = await reviewService.create(req.user, req.validated);
  res.status(201).json({ success: true, message: 'Thank you! Your review has been published', data: { review } });
});

const listMine = asyncHandler(async (req, res) => {
  const { reviews, pagination } = await reviewService.listMine(req.user, req.validated);
  res.status(200).json({ success: true, data: { reviews }, pagination });
});

const update = asyncHandler(async (req, res) => {
  const { id, ...fields } = req.validated;
  const review = await reviewService.updateMine(req.user, id, fields);
  res.status(200).json({ success: true, message: 'Review updated successfully', data: { review } });
});

const remove = asyncHandler(async (req, res) => {
  await reviewService.deleteMine(req.user, req.validated.id);
  res.status(200).json({ success: true, message: 'Review deleted successfully' });
});

// ---- Public / provider -----------------------------------------------------------

const listForProvider = asyncHandler(async (req, res) => {
  const { id, ...params } = req.validated;
  const { reviews, pagination, summary, provider } = await reviewService.listForProvider(id, params);
  res.status(200).json({ success: true, data: { provider, summary, reviews }, pagination });
});

const listForService = asyncHandler(async (req, res) => {
  const { id, ...params } = req.validated;
  const { reviews, pagination, summary, service } = await reviewService.listForService(id, params);
  res.status(200).json({ success: true, data: { service, summary, reviews }, pagination });
});

const listForOwnProvider = asyncHandler(async (req, res) => {
  const { reviews, pagination, summary } = await reviewService.listForOwnProvider(req.user, req.validated);
  res.status(200).json({ success: true, data: { summary, reviews }, pagination });
});

// ---- Admin -------------------------------------------------------------------

const listAdmin = asyncHandler(async (req, res) => {
  const { reviews, pagination } = await reviewService.listAdmin(req.validated);
  res.status(200).json({ success: true, data: { reviews }, pagination });
});

const setStatus = asyncHandler(async (req, res) => {
  const { id, status, note } = req.validated;
  const review = await reviewService.setStatus(req.user, id, { status, note });
  res.status(200).json({
    success: true,
    message: status === 'hidden' ? 'Review hidden' : 'Review restored',
    data: { review },
  });
});

const removeAdmin = asyncHandler(async (req, res) => {
  await reviewService.deleteAdmin(req.validated.id);
  res.status(200).json({ success: true, message: 'Review deleted successfully' });
});

module.exports = {
  create,
  listMine,
  update,
  remove,
  listForProvider,
  listForService,
  listForOwnProvider,
  listAdmin,
  setStatus,
  removeAdmin,
};
