const mongoose = require('mongoose');
const Review = require('../models/Review');
const Booking = require('../models/Booking');
const ProviderProfile = require('../models/ProviderProfile');
const Service = require('../models/Service');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const escapeRegex = require('../utils/escapeRegex');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { BOOKING_STATUS } = require('../constants/bookingStatus');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');
const { REVIEW_STATUS, REVIEW_EDIT_WINDOW_DAYS } = require('../constants/reviewStatus');
const serviceService = require('./serviceService');
const notificationService = require('./notificationService');

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  highest: { rating: -1, createdAt: -1 },
  lowest: { rating: 1, createdAt: -1 },
};

const DUPLICATE_MESSAGE = 'You have already reviewed this booking';
const reviewNotFound = () => new ApiError(404, 'Review not found');
const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

// ---------------------------------------------------------------------------
// Rating aggregates (provider + service)
// ---------------------------------------------------------------------------
//
// Strategy: NEVER increment/decrement counters. After every change the aggregate is
// recomputed from the reviews themselves (only `published` reviews count), so it cannot
// drift. Two requests changing reviews at the same moment could still interleave
// (A reads, B writes, A writes a stale value), so each recalculation re-reads after writing
// and repeats until the stored value matches the reviews.

const statsOf = async (field, id) => {
  const [row] = await Review.aggregate([
    { $match: { [field]: toObjectId(id), status: REVIEW_STATUS.PUBLISHED } },
    { $group: { _id: null, count: { $sum: 1 }, sum: { $sum: '$rating' } } },
  ]);
  const count = row ? row.count : 0;
  const sum = row ? row.sum : 0;
  return { count, sum, average: count === 0 ? 0 : Math.round((sum / count) * 100) / 100 };
};

const recalculate = async (Model, field, id) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const stats = await statsOf(field, id); // eslint-disable-line no-await-in-loop
    await Model.updateOne({ _id: id }, { $set: { averageRating: stats.average, totalReviews: stats.count } }); // eslint-disable-line no-await-in-loop
    const check = await statsOf(field, id); // eslint-disable-line no-await-in-loop
    if (check.count === stats.count && check.sum === stats.sum) return;
  }
};

const recalculateFor = (review) =>
  Promise.all([
    recalculate(ProviderProfile, 'provider', review.provider),
    recalculate(Service, 'service', review.service),
  ]);

// ---------------------------------------------------------------------------
// Presentation
// ---------------------------------------------------------------------------

// "Ali Raza" -> "Ali R." : reviewers are never identified by e-mail or full name publicly.
const displayName = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Customer';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
};

const toPublicView = (review) => ({
  _id: review._id,
  rating: review.rating,
  comment: review.comment,
  reviewer: displayName(review.customer && review.customer.name),
  service: { _id: review.service, title: review.serviceTitle },
  createdAt: review.createdAt,
  editedAt: review.editedAt,
});

// The provider sees the same as the public, plus which booking it belongs to.
const toProviderView = (review) => ({ ...toPublicView(review), booking: review.booking });

const toOwnView = (review) => review.toJSON();

const rangeSummary = async (field, id) => {
  const rows = await Review.aggregate([
    { $match: { [field]: toObjectId(id), status: REVIEW_STATUS.PUBLISHED } },
    { $group: { _id: '$rating', count: { $sum: 1 } } },
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  let sum = 0;
  rows.forEach((row) => {
    distribution[row._id] = row.count;
    total += row.count;
    sum += row._id * row.count;
  });
  return {
    averageRating: total === 0 ? 0 : Math.round((sum / total) * 100) / 100,
    totalReviews: total,
    distribution,
  };
};

// ---------------------------------------------------------------------------
// Customer
// ---------------------------------------------------------------------------

const create = async (user, { bookingId, rating, comment }) => {
  // IDOR: the booking is looked up together with its owner, so someone else's booking is "not found".
  const booking = await Booking.findOne({ _id: bookingId, customer: user._id });
  if (!booking) throw new ApiError(404, 'Booking not found');

  if (booking.status !== BOOKING_STATUS.COMPLETED) {
    throw new ApiError(409, `Only completed bookings can be reviewed (this booking is "${booking.status}")`);
  }
  if (await Review.exists({ booking: booking._id })) throw new ApiError(409, DUPLICATE_MESSAGE);

  let review;
  try {
    review = await Review.create({
      customer: user._id,
      provider: booking.provider, // taken from the booking, never from the request
      service: booking.service,
      booking: booking._id,
      serviceTitle: booking.serviceSnapshot.title,
      rating,
      comment: comment || undefined,
    });
  } catch (error) {
    throw error && error.code === 11000 ? new ApiError(409, DUPLICATE_MESSAGE) : error;
  }

  await recalculateFor(review);
  await notificationService.notifyReviewReceived(review);
  return toOwnView(review);
};

const listMine = async (user, { rating, sort, page, limit } = {}) => {
  const filter = { customer: user._id };
  if (rating) filter.rating = rating;
  const pagination = getPagination({ page, limit });
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ ...(SORTS[sort] || SORTS.newest), _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit),
    Review.countDocuments(filter),
  ]);
  return { reviews: reviews.map(toOwnView), pagination: buildPaginationMeta(pagination, total) };
};

const findOwnEditable = async (user, id) => {
  const review = await Review.findOne({ _id: id, customer: user._id });
  if (!review) throw reviewNotFound();
  if (review.status === REVIEW_STATUS.HIDDEN) {
    throw new ApiError(409, 'This review is under moderation and cannot be changed or deleted');
  }
  return review;
};

const updateMine = async (user, id, { rating, comment }) => {
  if (rating === undefined && comment === undefined) {
    throw new ApiError(400, 'Provide at least one field to update (rating, comment)');
  }
  const review = await findOwnEditable(user, id);

  const ageMs = Date.now() - review.createdAt.getTime();
  if (ageMs > REVIEW_EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    throw new ApiError(409, `Reviews can only be edited within ${REVIEW_EDIT_WINDOW_DAYS} days of writing them`);
  }

  if (rating !== undefined) review.rating = rating;
  if (comment !== undefined) review.comment = comment === '' ? undefined : comment;
  review.editedAt = new Date();
  await review.save();

  await recalculateFor(review);
  return toOwnView(review);
};

const deleteMine = async (user, id) => {
  const review = await findOwnEditable(user, id);
  // Conditional delete: if an admin hid it a moment ago, it is no longer deletable here.
  const deleted = await Review.findOneAndDelete({ _id: review._id, customer: user._id, status: REVIEW_STATUS.PUBLISHED });
  if (!deleted) throw new ApiError(409, 'This review is under moderation and cannot be changed or deleted');
  await recalculateFor(deleted);
};

// ---------------------------------------------------------------------------
// Public + provider lists
// ---------------------------------------------------------------------------

const listPublished = async (baseFilter, { rating, service, sort, page, limit }, present) => {
  const filter = { ...baseFilter, status: REVIEW_STATUS.PUBLISHED };
  if (rating) filter.rating = rating;
  if (service) filter.service = toObjectId(service);
  const pagination = getPagination({ page, limit });
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate('customer', 'name')
      .sort({ ...(SORTS[sort] || SORTS.newest), _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit),
    Review.countDocuments(filter),
  ]);
  return { reviews: reviews.map(present), pagination: buildPaginationMeta(pagination, total) };
};

// A provider's reviews are public only while the provider itself is public (verified + active).
const listForProvider = async (providerId, params = {}) => {
  const provider = await ProviderProfile.findOne({
    _id: providerId,
    verificationStatus: VERIFICATION_STATUS.VERIFIED,
    isActive: true,
  }).select('businessName');
  if (!provider) throw new ApiError(404, 'Provider not found');

  const [list, summary] = await Promise.all([
    listPublished({ provider: provider._id }, params, toPublicView),
    rangeSummary('provider', provider._id),
  ]);
  return { ...list, summary, provider: { _id: provider._id, businessName: provider.businessName } };
};

// Same visibility rules as the public service pages (hidden services look non-existent).
const listForService = async (serviceId, params = {}) => {
  const service = await serviceService.getPublic(serviceId);
  const [list, summary] = await Promise.all([
    listPublished({ service: toObjectId(serviceId) }, params, toPublicView),
    rangeSummary('service', serviceId),
  ]);
  return { ...list, summary, service: { _id: service._id, title: service.title } };
};

// The logged-in provider's own reviews (published ones; moderated reviews are not shown).
const listForOwnProvider = async (user, params = {}) => {
  const profile = await ProviderProfile.findOne({ user: user._id }).select('_id');
  if (!profile) throw new ApiError(404, 'Provider profile not found. Create your profile first');
  const [list, summary] = await Promise.all([
    listPublished({ provider: profile._id }, params, toProviderView),
    rangeSummary('provider', profile._id),
  ]);
  return { ...list, summary };
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const populateAdmin = (query) =>
  query
    .populate('customer', 'name email')
    .populate('provider', 'businessName')
    .populate('moderatedBy', 'name');

const listAdmin = async ({ status, provider, service, customer, rating, q, sort, page, limit } = {}) => {
  const filter = {};
  if (status) filter.status = status;
  if (provider) filter.provider = toObjectId(provider);
  if (service) filter.service = toObjectId(service);
  if (customer) filter.customer = toObjectId(customer);
  if (rating) filter.rating = rating;
  if (q) {
    const regex = { $regex: escapeRegex(q), $options: 'i' };
    const [users, providers] = await Promise.all([
      User.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').limit(500),
      ProviderProfile.find({ businessName: regex }).select('_id').limit(500),
    ]);
    filter.$or = [
      { comment: regex },
      { serviceTitle: regex },
      { customer: { $in: users.map((u) => u._id) } },
      { provider: { $in: providers.map((p) => p._id) } },
    ];
  }

  const pagination = getPagination({ page, limit });
  const [reviews, total] = await Promise.all([
    populateAdmin(
      Review.find(filter)
        .sort({ ...(SORTS[sort] || SORTS.newest), _id: 1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
    ),
    Review.countDocuments(filter),
  ]);
  return { reviews: reviews.map((r) => r.toJSON()), pagination: buildPaginationMeta(pagination, total) };
};

// Hide or restore. The review text and rating are never touched by moderation.
const setStatus = async (admin, id, { status, note }) => {
  const review = await Review.findOneAndUpdate(
    { _id: id, status: { $ne: status } },
    {
      $set: {
        status,
        moderationNote: note || undefined,
        moderatedBy: admin._id,
        moderatedAt: new Date(),
      },
    },
    { returnDocument: 'after', runValidators: true }
  );
  if (!review) {
    if (await Review.exists({ _id: id })) throw new ApiError(409, `This review is already ${status}`);
    throw reviewNotFound();
  }
  await recalculateFor(review);
  return populateAdmin(Review.findById(review._id)).then((r) => r.toJSON());
};

// Moderation rule: a review must be HIDDEN before it can be deleted (two deliberate steps,
// and the hide leaves a note and moderator on record).
const deleteAdmin = async (id) => {
  const deleted = await Review.findOneAndDelete({ _id: id, status: REVIEW_STATUS.HIDDEN });
  if (!deleted) {
    if (await Review.exists({ _id: id })) {
      throw new ApiError(409, 'Hide the review first; only hidden reviews can be deleted');
    }
    throw reviewNotFound();
  }
  await recalculateFor(deleted);
};

module.exports = {
  create,
  listMine,
  updateMine,
  deleteMine,
  listForProvider,
  listForService,
  listForOwnProvider,
  listAdmin,
  setStatus,
  deleteAdmin,
};
