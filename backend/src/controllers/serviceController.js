const asyncHandler = require('../utils/asyncHandler');
const serviceService = require('../services/serviceService');

// ---- Provider (own services) ------------------------------------------------

const create = asyncHandler(async (req, res) => {
  const service = await serviceService.create(req.user, req.validated);
  res.status(201).json({ success: true, message: 'Service created successfully', data: { service } });
});

const listOwn = asyncHandler(async (req, res) => {
  const { services, pagination } = await serviceService.listOwn(req.user._id, req.validated);
  res.status(200).json({ success: true, data: { services }, pagination });
});

const getOwn = asyncHandler(async (req, res) => {
  const service = await serviceService.getOwn(req.user._id, req.validated.id);
  res.status(200).json({ success: true, data: { service } });
});

const updateOwn = asyncHandler(async (req, res) => {
  const { id, ...fields } = req.validated;
  const service = await serviceService.updateOwn(req.user._id, id, fields);
  res.status(200).json({ success: true, message: 'Service updated successfully', data: { service } });
});

const setOwnStatus = asyncHandler(async (req, res) => {
  const service = await serviceService.setOwnStatus(req.user._id, req.validated.id, req.validated.isActive);
  res.status(200).json({
    success: true,
    message: service.isActive ? 'Service activated successfully' : 'Service deactivated successfully',
    data: { service },
  });
});

const removeOwn = asyncHandler(async (req, res) => {
  await serviceService.removeOwn(req.user._id, req.validated.id);
  res.status(200).json({ success: true, message: 'Service deleted successfully' });
});

// ---- Public -----------------------------------------------------------------

const listPublic = asyncHandler(async (req, res) => {
  const { services, pagination } = await serviceService.listPublic(req.validated);
  res.status(200).json({ success: true, data: { services }, pagination });
});

const getPublic = asyncHandler(async (req, res) => {
  const service = await serviceService.getPublic(req.validated.id);
  res.status(200).json({ success: true, data: { service } });
});

// ---- Admin ------------------------------------------------------------------

const listAdmin = asyncHandler(async (req, res) => {
  const { services, pagination } = await serviceService.listAdmin(req.validated);
  res.status(200).json({ success: true, data: { services }, pagination });
});

const getAdmin = asyncHandler(async (req, res) => {
  const service = await serviceService.getAdmin(req.validated.id);
  res.status(200).json({ success: true, data: { service } });
});

const setAdminStatus = asyncHandler(async (req, res) => {
  const service = await serviceService.setAdminStatus(req.validated.id, req.validated.isActive);
  res.status(200).json({
    success: true,
    message: service.isActive ? 'Service activated successfully' : 'Service deactivated successfully',
    data: { service },
  });
});

const removeAdmin = asyncHandler(async (req, res) => {
  await serviceService.removeAdmin(req.validated.id);
  res.status(200).json({ success: true, message: 'Service deleted successfully' });
});

module.exports = {
  create,
  listOwn,
  getOwn,
  updateOwn,
  setOwnStatus,
  removeOwn,
  listPublic,
  getPublic,
  listAdmin,
  getAdmin,
  setAdminStatus,
  removeAdmin,
};
