const ProviderProfile = require('../models/ProviderProfile');
const ServiceCategory = require('../models/ServiceCategory');
const Service = require('../models/Service');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const notificationService = require('./notificationService');
const escapeRegex = require('../utils/escapeRegex');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { CASE_INSENSITIVE } = require('../constants/collation');
const { ROLES } = require('../constants/roles');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');

const EDITABLE_FIELDS = [
  'businessName',
  'bio',
  'phone',
  'profileImage',
  'serviceAreas',
  'categories',
  'experienceYears',
  'isAvailable',
];
// Optional text fields that an empty string clears.
const CLEARABLE_FIELDS = ['bio', 'profileImage'];

const SORTS = {
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  businessName: { businessName: 1 },
  '-businessName': { businessName: -1 },
  averageRating: { averageRating: 1 },
  '-averageRating': { averageRating: -1 },
  experienceYears: { experienceYears: 1 },
  '-experienceYears': { experienceYears: -1 },
};

const USER_FIELDS = 'name email phone city role isActive';
const CATEGORY_FIELDS = 'name slug icon isActive';

const DUPLICATE_PROFILE_MESSAGE = 'You already have a provider profile';

const profileNotFound = () => new ApiError(404, 'Provider profile not found. Create your profile first');
const providerNotFound = () => new ApiError(404, 'Provider not found');

const populateOwn = (query) => query.populate('categories', CATEGORY_FIELDS);
const populateAdmin = (query) =>
  query.populate('user', USER_FIELDS).populate('categories', CATEGORY_FIELDS);

// Case-insensitive de-duplication that keeps the first spelling.
const uniqueAreas = (areas) => {
  const seen = new Set();
  return areas.filter((area) => {
    const key = area.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// Every category must exist AND be active. Returns the de-duplicated id list.
const resolveCategories = async (ids, field = 'categories') => {
  const unique = [...new Set(ids.map(String))];
  const count = await ServiceCategory.countDocuments({ _id: { $in: unique }, isActive: true });
  if (count !== unique.length) {
    throw new ApiError(400, 'Validation failed', [
      { field, message: 'One or more categories do not exist or are inactive' },
    ]);
  }
  return unique;
};

const normalise = async (data) => {
  const values = {};
  EDITABLE_FIELDS.forEach((field) => {
    if (data[field] === undefined) return;
    values[field] = CLEARABLE_FIELDS.includes(field) && data[field] === '' ? undefined : data[field];
  });
  if (values.serviceAreas) values.serviceAreas = uniqueAreas(values.serviceAreas);
  if (values.categories) values.categories = await resolveCategories(values.categories);
  return values;
};

// ---------------------------------------------------------------------------
// Provider (own profile only: lookups are always by the authenticated user's id)
// ---------------------------------------------------------------------------

const createProfile = async (user, data) => {
  if (await ProviderProfile.exists({ user: user._id })) {
    throw new ApiError(409, DUPLICATE_PROFILE_MESSAGE);
  }

  const values = await normalise(data);
  // Providers must give a phone at registration, so it is the default here.
  values.phone = values.phone || user.phone;
  if (!values.phone) {
    throw new ApiError(400, 'Validation failed', [{ field: 'phone', message: 'Phone number is required' }]);
  }

  try {
    const profile = await ProviderProfile.create({ ...values, user: user._id });
    return await populateOwn(ProviderProfile.findById(profile._id));
  } catch (error) {
    throw error && error.code === 11000 ? new ApiError(409, DUPLICATE_PROFILE_MESSAGE) : error;
  }
};

const getOwnProfile = async (userId) => {
  const profile = await populateOwn(ProviderProfile.findOne({ user: userId }));
  if (!profile) throw profileNotFound();
  return profile;
};

const updateOwnProfile = async (userId, data) => {
  const provided = EDITABLE_FIELDS.filter((field) => data[field] !== undefined);
  if (provided.length === 0) {
    throw new ApiError(400, `Provide at least one field to update (${EDITABLE_FIELDS.join(', ')})`);
  }

  const profile = await ProviderProfile.findOne({ user: userId });
  if (!profile) throw profileNotFound();

  const values = await normalise(data);

  // Services must stay inside the provider's declared categories (Module 4 integrity rule).
  if (values.categories) {
    const stillAllowed = values.categories.map(String);
    const inUse = await Service.distinct('category', { provider: profile._id });
    if (inUse.some((id) => !stillAllowed.includes(String(id)))) {
      throw new ApiError(
        409,
        'You cannot remove a category that is used by one of your services. Change or delete those services first'
      );
    }
  }

  profile.set(values); // whitelisted: verification / status / rating can never be set here
  await profile.save();
  return populateOwn(ProviderProfile.findById(profile._id));
};

const setOwnAvailability = async (userId, isAvailable) => {
  const profile = await populateOwn(
    ProviderProfile.findOneAndUpdate({ user: userId }, { $set: { isAvailable } }, { returnDocument: 'after', runValidators: true })
  );
  if (!profile) throw profileNotFound();
  return profile;
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const list = async ({ verificationStatus, isAvailable, isActive, category, q, sort, page, limit } = {}) => {
  const filter = {};
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (isAvailable !== undefined) filter.isAvailable = isAvailable === 'true';
  if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (category) filter.categories = category;

  if (q) {
    // Search business name, service areas, phone AND the owner's name / email.
    const regex = { $regex: escapeRegex(q), $options: 'i' };
    const owners = await User.find({ role: ROLES.PROVIDER, $or: [{ name: regex }, { email: regex }] })
      .select('_id')
      .limit(500);
    filter.$or = [
      { businessName: regex },
      { serviceAreas: regex },
      { phone: regex },
      { user: { $in: owners.map((owner) => owner._id) } },
    ];
  }

  const pagination = getPagination({ page, limit });

  const [providers, total] = await Promise.all([
    populateAdmin(
      ProviderProfile.find(filter)
        .collation(CASE_INSENSITIVE)
        .sort(SORTS[sort] || SORTS['-createdAt'])
        .skip(pagination.skip)
        .limit(pagination.limit)
    ),
    ProviderProfile.countDocuments(filter),
  ]);

  return { providers, pagination: buildPaginationMeta(pagination, total) };
};

const getById = async (id) => {
  const provider = await populateAdmin(ProviderProfile.findById(id));
  if (!provider) throw providerNotFound();
  return provider;
};

const setVerification = async (id, { verificationStatus, note }) => {
  const profile = await ProviderProfile.findById(id);
  if (!profile) throw providerNotFound();

  const changed = profile.verificationStatus !== verificationStatus;
  const previousUpdatedAt = profile.updatedAt;
  profile.verificationStatus = verificationStatus;
  profile.verificationNote = note || undefined;
  profile.verifiedAt = verificationStatus === VERIFICATION_STATUS.VERIFIED ? new Date() : undefined;
  await profile.save();

  // A repeated identical decision is not news for the provider.
  if (changed) await notificationService.notifyVerificationDecision(profile, previousUpdatedAt);

  return getById(id);
};

// Activating / deactivating a provider account: the login account (User.isActive, enforced
// by the "protect" middleware on every request) and the profile flag are kept in sync.
const setStatus = async (id, isActive) => {
  const profile = await ProviderProfile.findById(id);
  if (!profile) throw providerNotFound();

  const changed = profile.isActive !== isActive;
  const previousUpdatedAt = profile.updatedAt;
  await User.updateOne({ _id: profile.user }, { $set: { isActive } });
  profile.isActive = isActive;
  await profile.save();

  if (changed) await notificationService.notifyAccountStatusChanged(profile, previousUpdatedAt);

  return getById(id);
};

module.exports = {
  resolveCategories,
  createProfile,
  getOwnProfile,
  updateOwnProfile,
  setOwnAvailability,
  list,
  getById,
  setVerification,
  setStatus,
};
