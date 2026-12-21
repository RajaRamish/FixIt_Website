const asyncHandler = require('../utils/asyncHandler');
const categoryService = require('../services/categoryService');

// ---- Public (visitors, customers, providers) -------------------------------

const listPublic = asyncHandler(async (req, res) => {
  const { categories, pagination } = await categoryService.list({ ...req.validated, publicOnly: true });
  res.status(200).json({ success: true, data: { categories }, pagination });
});

const getPublic = asyncHandler(async (req, res) => {
  const category = await categoryService.getById(req.validated.id, { publicOnly: true });
  res.status(200).json({ success: true, data: { category } });
});

// ---- Admin ------------------------------------------------------------------

const listAdmin = asyncHandler(async (req, res) => {
  const { categories, pagination } = await categoryService.list(req.validated);
  res.status(200).json({ success: true, data: { categories }, pagination });
});

const getAdmin = asyncHandler(async (req, res) => {
  const category = await categoryService.getById(req.validated.id);
  res.status(200).json({ success: true, data: { category } });
});

const create = asyncHandler(async (req, res) => {
  const category = await categoryService.create(req.validated);
  res.status(201).json({
    success: true,
    message: 'Category created successfully',
    data: { category },
  });
});

const update = asyncHandler(async (req, res) => {
  const { id, ...fields } = req.validated;
  const category = await categoryService.update(id, fields);
  res.status(200).json({
    success: true,
    message: 'Category updated successfully',
    data: { category },
  });
});

const setStatus = asyncHandler(async (req, res) => {
  const category = await categoryService.setStatus(req.validated.id, req.validated.isActive);
  res.status(200).json({
    success: true,
    message: category.isActive ? 'Category activated successfully' : 'Category deactivated successfully',
    data: { category },
  });
});

const remove = asyncHandler(async (req, res) => {
  await categoryService.remove(req.validated.id);
  res.status(200).json({ success: true, message: 'Category deleted successfully' });
});

module.exports = { listPublic, getPublic, listAdmin, getAdmin, create, update, setStatus, remove };
