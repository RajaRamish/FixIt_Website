const mongoose = require('mongoose');
const ServiceCategory = require('../models/ServiceCategory');
const ApiError = require('../utils/ApiError');
const slugify = require('../utils/slugify');
const escapeRegex = require('../utils/escapeRegex');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { CASE_INSENSITIVE } = require('../constants/collation');

const EDITABLE_FIELDS = ['name', 'description', 'icon', 'image'];

const SORTS = {
  name: { name: 1 },
  '-name': { name: -1 },
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
};

// Collections that will reference a category. Deletion is blocked while any of them
// still points at it. Models that are not registered yet (later modules) are skipped.
const CATEGORY_REFERENCES = [
  { model: 'ProviderProfile', field: 'categories' },
  { model: 'Service', field: 'category' },
  { model: 'Booking', field: 'category' },
];

const DUPLICATE_MESSAGE = 'A category with this name already exists';

const notFound = () => new ApiError(404, 'Category not found');

const translateDuplicateKeyError = (error) =>
  error && error.code === 11000 ? new ApiError(409, DUPLICATE_MESSAGE) : error;

const assertNameAvailable = async (name, excludeId) => {
  const filter = { $or: [{ name }, { slug: slugify(name) }] };
  if (excludeId) filter._id = { $ne: excludeId };
  const duplicate = await ServiceCategory.findOne(filter).collation(CASE_INSENSITIVE).select('_id');
  if (duplicate) throw new ApiError(409, DUPLICATE_MESSAGE);
};

const isCategoryInUse = async (categoryId) => {
  for (const { model, field } of CATEGORY_REFERENCES) {
    if (!mongoose.modelNames().includes(model)) continue;
    // eslint-disable-next-line no-await-in-loop
    const count = await mongoose.model(model).countDocuments({ [field]: categoryId });
    if (count > 0) return true;
  }
  return false;
};

// publicOnly=true -> only active categories (visitors/customers).
const list = async ({ publicOnly = false, isActive, q, sort, page, limit } = {}) => {
  const filter = {};
  if (publicOnly) filter.isActive = true;
  else if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (q) filter.name = { $regex: escapeRegex(q), $options: 'i' };

  const pagination = getPagination({ page, limit });

  const [categories, total] = await Promise.all([
    ServiceCategory.find(filter)
      .collation(CASE_INSENSITIVE)
      .sort(SORTS[sort] || SORTS.name)
      .skip(pagination.skip)
      .limit(pagination.limit),
    ServiceCategory.countDocuments(filter),
  ]);

  return { categories, pagination: buildPaginationMeta(pagination, total) };
};

const getById = async (id, { publicOnly = false } = {}) => {
  const filter = { _id: id };
  if (publicOnly) filter.isActive = true; // inactive categories look non-existent to the public
  const category = await ServiceCategory.findOne(filter);
  if (!category) throw notFound();
  return category;
};

const create = async (data) => {
  await assertNameAvailable(data.name);
  try {
    return await ServiceCategory.create({
      name: data.name,
      description: data.description || undefined,
      icon: data.icon || undefined,
      image: data.image || undefined,
    });
  } catch (error) {
    throw translateDuplicateKeyError(error);
  }
};

const update = async (id, data) => {
  const updates = EDITABLE_FIELDS.filter((field) => data[field] !== undefined);
  if (updates.length === 0) {
    throw new ApiError(400, `Provide at least one field to update (${EDITABLE_FIELDS.join(', ')})`);
  }

  const category = await getById(id);

  if (data.name !== undefined && data.name !== category.name) {
    await assertNameAvailable(data.name, category._id);
  }

  updates.forEach((field) => {
    // An empty string clears an optional field; name can never be cleared (schema requires it).
    category.set(field, data[field] === '' && field !== 'name' ? undefined : data[field]);
  });

  try {
    return await category.save();
  } catch (error) {
    throw translateDuplicateKeyError(error);
  }
};

const setStatus = async (id, isActive) => {
  const category = await ServiceCategory.findByIdAndUpdate(
    id,
    { $set: { isActive } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!category) throw notFound();
  return category;
};

const remove = async (id) => {
  const category = await getById(id);

  if (await isCategoryInUse(category._id)) {
    throw new ApiError(
      409,
      'This category is in use by providers or bookings and cannot be deleted. Deactivate it instead.'
    );
  }

  await category.deleteOne();
};

module.exports = { list, getById, create, update, setStatus, remove };
