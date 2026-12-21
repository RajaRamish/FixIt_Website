const mongoose = require('mongoose');
const Service = require('../models/Service');
const ProviderProfile = require('../models/ProviderProfile');
const Booking = require('../models/Booking');
const ServiceCategory = require('../models/ServiceCategory');
const ApiError = require('../utils/ApiError');
const slugify = require('../utils/slugify');
const escapeRegex = require('../utils/escapeRegex');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { CASE_INSENSITIVE } = require('../constants/collation');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');
const { resolveCategories } = require('./providerService');
const { OPEN_STATUSES } = require('../constants/bookingStatus');

const EDITABLE_FIELDS = [
  'title',
  'description',
  'category',
  'basePrice',
  'priceType',
  'estimatedDuration',
  'image',
  'images',
  'isActive',
];
const CLEARABLE_FIELDS = ['image'];

const SORTS = {
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  basePrice: { basePrice: 1 },
  '-basePrice': { basePrice: -1 },
  title: { title: 1 },
  '-title': { title: -1 },
};
const PUBLIC_SORTS = {
  ...SORTS,
  averageRating: { 'provider.averageRating': 1, 'provider.totalReviews': 1 },
  '-averageRating': { 'provider.averageRating': -1, 'provider.totalReviews': -1 },
};

const CATEGORY_FIELDS = 'name slug icon isActive';
const DUPLICATE_MESSAGE = 'You already have a service with this title';

const notFound = () => new ApiError(404, 'Service not found');
const noProfile = () => new ApiError(404, 'Provider profile not found. Create your profile first');

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const buildFilter = ({ q, category, priceType, minPrice, maxPrice, isActive }) => {
  const filter = {};
  if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (category) filter.category = toObjectId(category);
  if (priceType) filter.priceType = priceType;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.basePrice = {};
    if (minPrice !== undefined) filter.basePrice.$gte = minPrice;
    if (maxPrice !== undefined) filter.basePrice.$lte = maxPrice;
  }
  if (q) {
    const regex = { $regex: escapeRegex(q), $options: 'i' };
    filter.$or = [{ title: regex }, { description: regex }];
  }
  return filter;
};

// Case-insensitive duplicate title check within ONE provider (different providers may
// of course offer services with the same title).
const assertTitleAvailable = async (providerId, title, excludeId) => {
  const filter = { provider: providerId, $or: [{ title }, { slug: slugify(title) }] };
  if (excludeId) filter._id = { $ne: excludeId };
  const duplicate = await Service.findOne(filter).collation(CASE_INSENSITIVE).select('_id');
  if (duplicate) throw new ApiError(409, DUPLICATE_MESSAGE);
};

// A service category must exist, be active AND be one the provider declared on their profile.
const assertCategoryAllowed = async (profile, categoryId) => {
  const [resolved] = await resolveCategories([categoryId], 'category');
  if (!profile.categories.some((id) => String(id) === resolved)) {
    throw new ApiError(400, 'Validation failed', [
      {
        field: 'category',
        message: 'This category is not one of your service categories. Add it to your provider profile first',
      },
    ]);
  }
  return resolved;
};

const getOwnProfile = async (userId) => {
  const profile = await ProviderProfile.findOne({ user: userId });
  if (!profile) throw noProfile();
  return profile;
};

// Ownership is enforced in the query itself: someone else's service is simply "not found".
const findOwned = async (userId, id) => {
  const service = await Service.findOne({ _id: id, user: userId });
  if (!service) throw notFound();
  return service;
};

const populateOwn = (query) => query.populate('category', CATEGORY_FIELDS);
const populateAdmin = (query) =>
  query
    .populate('category', CATEGORY_FIELDS)
    .populate('provider', 'businessName verificationStatus isActive isAvailable averageRating totalReviews serviceAreas')
    .populate('user', 'name email phone isActive');

const translateDuplicate = (error) =>
  error && error.code === 11000 ? new ApiError(409, DUPLICATE_MESSAGE) : error;

// ---------------------------------------------------------------------------
// Provider (own services only)
// ---------------------------------------------------------------------------

const create = async (user, data) => {
  const profile = await getOwnProfile(user._id);
  const category = await assertCategoryAllowed(profile, data.category);
  await assertTitleAvailable(profile._id, data.title);

  try {
    const service = await Service.create({
      provider: profile._id, // ownership comes from the token, never from the request body
      user: user._id,
      category,
      title: data.title,
      description: data.description,
      basePrice: data.basePrice,
      priceType: data.priceType,
      estimatedDuration: data.estimatedDuration,
      image: data.image || undefined,
      images: data.images ? [...new Set(data.images)] : undefined,
      isActive: data.isActive,
    });
    return await populateOwn(Service.findById(service._id));
  } catch (error) {
    throw translateDuplicate(error);
  }
};

const listOwn = async (userId, params = {}) => {
  const { sort, page, limit } = params;
  const filter = { ...buildFilter(params), user: userId };
  const pagination = getPagination({ page, limit });

  const [services, total] = await Promise.all([
    populateOwn(
      Service.find(filter)
        .collation(CASE_INSENSITIVE)
        .sort({ ...(SORTS[sort] || SORTS['-createdAt']), _id: 1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
    ),
    Service.countDocuments(filter),
  ]);
  return { services, pagination: buildPaginationMeta(pagination, total) };
};

const getOwn = async (userId, id) => {
  const service = await populateOwn(Service.findOne({ _id: id, user: userId }));
  if (!service) throw notFound();
  return service;
};

const updateOwn = async (userId, id, data) => {
  if (!EDITABLE_FIELDS.some((field) => data[field] !== undefined)) {
    throw new ApiError(400, `Provide at least one field to update (${EDITABLE_FIELDS.join(', ')})`);
  }

  const service = await findOwned(userId, id);

  if (data.title !== undefined && data.title !== service.title) {
    await assertTitleAvailable(service.provider, data.title, service._id);
  }
  if (data.category !== undefined && String(data.category) !== String(service.category)) {
    const profile = await getOwnProfile(userId);
    data.category = await assertCategoryAllowed(profile, data.category);
  }

  EDITABLE_FIELDS.forEach((field) => {
    if (data[field] === undefined) return;
    let value = data[field];
    if (CLEARABLE_FIELDS.includes(field) && value === '') value = undefined;
    if (field === 'images') value = [...new Set(value)];
    service.set(field, value);
  });

  try {
    await service.save();
  } catch (error) {
    throw translateDuplicate(error);
  }
  return populateOwn(Service.findById(service._id));
};

const setOwnStatus = async (userId, id, isActive) => {
  const service = await populateOwn(
    Service.findOneAndUpdate({ _id: id, user: userId }, { $set: { isActive } }, { returnDocument: 'after', runValidators: true })
  );
  if (!service) throw notFound();
  return service;
};

// Module 5 integrity rule: a service that still has open bookings cannot be deleted.
// (Finished bookings are safe: they keep their own snapshot of the service.)
const assertNoOpenBookings = async (serviceId) => {
  if (await Booking.exists({ service: serviceId, status: { $in: OPEN_STATUSES } })) {
    throw new ApiError(
      409,
      'This service has open bookings and cannot be deleted. Deactivate it instead, or finish/cancel the bookings first'
    );
  }
};

const removeOwn = async (userId, id) => {
  const service = await findOwned(userId, id);
  await assertNoOpenBookings(service._id);
  await service.deleteOne();
};

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------
//
// Visibility policy: a service is public only when
//   - the service itself is active,
//   - its category is active,
//   - its provider profile is VERIFIED by an admin and the account is active.
// (Providers that are pending, rejected or deactivated never appear. "isAvailable" does not
//  hide a service; customers can filter on it with ?isAvailable=true.)

const PUBLIC_PROVIDER_PROJECTION = {
  _id: '$provider._id',
  businessName: '$provider.businessName',
  profileImage: '$provider.profileImage',
  serviceAreas: '$provider.serviceAreas',
  experienceYears: '$provider.experienceYears',
  isAvailable: '$provider.isAvailable',
  averageRating: '$provider.averageRating',
  totalReviews: '$provider.totalReviews',
};

const publicPipeline = (serviceMatch, providerMatch = {}) => [
  { $match: { ...serviceMatch, isActive: true } },
  {
    $lookup: {
      from: ProviderProfile.collection.name,
      localField: 'provider',
      foreignField: '_id',
      as: 'provider',
    },
  },
  { $unwind: '$provider' },
  {
    $match: {
      'provider.verificationStatus': VERIFICATION_STATUS.VERIFIED,
      'provider.isActive': true,
      ...providerMatch,
    },
  },
  {
    $lookup: {
      from: ServiceCategory.collection.name,
      localField: 'category',
      foreignField: '_id',
      as: 'category',
    },
  },
  { $unwind: '$category' },
  { $match: { 'category.isActive': true } },
];

const PUBLIC_SHAPE = {
  $project: {
    title: 1,
    slug: 1,
    description: 1,
    basePrice: 1,
    priceType: 1,
    estimatedDuration: 1,
    image: 1,
    images: 1,
    isActive: 1,
    averageRating: 1,
    totalReviews: 1,
    createdAt: 1,
    updatedAt: 1,
    category: { _id: '$category._id', name: '$category.name', slug: '$category.slug', icon: '$category.icon' },
    provider: PUBLIC_PROVIDER_PROJECTION,
  },
};

const listPublic = async (params = {}) => {
  const { sort, page, limit, provider, serviceArea, isAvailable } = params;
  const serviceMatch = buildFilter({ ...params, isActive: undefined });
  if (provider) serviceMatch.provider = toObjectId(provider);

  const providerMatch = {};
  if (serviceArea) providerMatch['provider.serviceAreas'] = { $regex: escapeRegex(serviceArea), $options: 'i' };
  if (isAvailable !== undefined) providerMatch['provider.isAvailable'] = isAvailable === 'true';

  const pagination = getPagination({ page, limit });
  const order = { ...(PUBLIC_SORTS[sort] || PUBLIC_SORTS['-createdAt']), _id: 1 }; // _id = stable pages

  const [result] = await Service.aggregate([
    ...publicPipeline(serviceMatch, providerMatch),
    {
      $facet: {
        items: [{ $sort: order }, { $skip: pagination.skip }, { $limit: pagination.limit }, PUBLIC_SHAPE],
        total: [{ $count: 'count' }],
      },
    },
  ]).collation(CASE_INSENSITIVE);

  const total = result.total[0] ? result.total[0].count : 0;
  return { services: result.items, pagination: buildPaginationMeta(pagination, total) };
};

const getPublic = async (id) => {
  const [service] = await Service.aggregate([
    ...publicPipeline({ _id: toObjectId(id) }),
    PUBLIC_SHAPE,
  ]);
  if (!service) throw notFound(); // hidden services look non-existent
  return service;
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const listAdmin = async (params = {}) => {
  const { sort, page, limit, provider, q } = params;
  const filter = buildFilter(params);
  if (provider) filter.provider = toObjectId(provider);

  if (q) {
    // Admins can also search by the provider's business name.
    const providers = await ProviderProfile.find({
      businessName: { $regex: escapeRegex(q), $options: 'i' },
    })
      .select('_id')
      .limit(500);
    filter.$or.push({ provider: { $in: providers.map((p) => p._id) } });
  }

  const pagination = getPagination({ page, limit });
  const [services, total] = await Promise.all([
    populateAdmin(
      Service.find(filter)
        .collation(CASE_INSENSITIVE)
        .sort({ ...(SORTS[sort] || SORTS['-createdAt']), _id: 1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
    ),
    Service.countDocuments(filter),
  ]);
  return { services, pagination: buildPaginationMeta(pagination, total) };
};

const getAdmin = async (id) => {
  const service = await populateAdmin(Service.findById(id));
  if (!service) throw notFound();
  return service;
};

const setAdminStatus = async (id, isActive) => {
  const service = await Service.findByIdAndUpdate(id, { $set: { isActive } }, { returnDocument: 'after', runValidators: true });
  if (!service) throw notFound();
  return getAdmin(id);
};

const removeAdmin = async (id) => {
  const service = await Service.findById(id);
  if (!service) throw notFound();
  await assertNoOpenBookings(service._id);
  await service.deleteOne();
};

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
  // Shared with the AI module so it can never recommend a service the public API would hide.
  publicPipeline,
  PUBLIC_SHAPE,
};
