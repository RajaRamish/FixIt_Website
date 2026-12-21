// Read-only analytics for the admin dashboard. Everything here is computed from the real
// collections with aggregation pipelines: no cached or invented numbers. When there is no
// data the counts are 0 and averages are null (never a made-up value).
const User = require('../models/User');
const ProviderProfile = require('../models/ProviderProfile');
const ServiceCategory = require('../models/ServiceCategory');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { resolveRange, rangeMatch, TIMEZONE } = require('../utils/dateRange');
const { ROLES } = require('../constants/roles');
const { BOOKING_STATUS } = require('../constants/bookingStatus');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');
const { REVIEW_STATUS } = require('../constants/reviewStatus');
const { RECENT_TYPES } = require('../validators/dashboardValidators');

const round2 = (n) => Math.round(n * 100) / 100;
const ratio = (part, whole) => (whole > 0 ? round2(part / whole) : null);

// { key: count } with every expected key present (0 when missing).
const zeroFilled = (keys, rows, keyOf = (r) => r._id, valueOf = (r) => r.count) => {
  const out = {};
  keys.forEach((key) => { out[key] = 0; });
  rows.forEach((row) => { out[keyOf(row)] = valueOf(row); });
  return out;
};

const PERIOD_FORMATS = { day: '%Y-%m-%d', week: '%G-W%V', month: '%Y-%m' }; // ISO week for "week"
const periodExpr = (groupBy, field = '$createdAt') => ({
  $dateToString: { format: PERIOD_FORMATS[groupBy], date: field, timezone: TIMEZONE },
});

const rangeInfo = (range, groupBy) => ({
  dateFrom: range.dateFrom,
  dateTo: range.dateTo,
  ...(groupBy ? { groupBy } : {}),
  timezone: 'UTC+05:00',
});

// ---------------------------------------------------------------------------
// 1. Overview
// ---------------------------------------------------------------------------

const getOverview = async () => {
  const [users, profiles, services, categories, bookings, reviews] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    ProviderProfile.aggregate([{ $group: { _id: '$verificationStatus', count: { $sum: 1 } } }]),
    Service.aggregate([{ $group: { _id: '$isActive', count: { $sum: 1 } } }]),
    ServiceCategory.aggregate([{ $group: { _id: '$isActive', count: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Review.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, ratingSum: { $sum: '$rating' } } }]),
  ]);

  const byRole = zeroFilled(Object.values(ROLES), users);
  const byVerification = zeroFilled(Object.values(VERIFICATION_STATUS), profiles);
  const byBooking = zeroFilled(Object.values(BOOKING_STATUS), bookings);
  const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);

  const published = reviews.find((r) => r._id === REVIEW_STATUS.PUBLISHED) || { count: 0, ratingSum: 0 };
  const hidden = reviews.find((r) => r._id === REVIEW_STATUS.HIDDEN) || { count: 0 };
  const activeServices = (services.find((r) => r._id === true) || { count: 0 }).count;
  const inactiveServices = (services.find((r) => r._id === false) || { count: 0 }).count;

  return {
    users: {
      total: sum(byRole),
      customers: byRole[ROLES.CUSTOMER],
      providers: byRole[ROLES.PROVIDER], // provider accounts
      admins: byRole[ROLES.ADMIN],
    },
    providers: {
      withProfile: sum(byVerification),
      verified: byVerification[VERIFICATION_STATUS.VERIFIED],
      pendingVerification: byVerification[VERIFICATION_STATUS.PENDING],
      rejected: byVerification[VERIFICATION_STATUS.REJECTED],
    },
    services: { total: activeServices + inactiveServices, active: activeServices, inactive: inactiveServices },
    categories: {
      total: categories.reduce((n, r) => n + r.count, 0),
      active: (categories.find((r) => r._id === true) || { count: 0 }).count,
    },
    bookings: {
      total: sum(byBooking),
      pending: byBooking[BOOKING_STATUS.PENDING],
      accepted: byBooking[BOOKING_STATUS.ACCEPTED],
      inProgress: byBooking[BOOKING_STATUS.IN_PROGRESS],
      completed: byBooking[BOOKING_STATUS.COMPLETED],
      cancelled: byBooking[BOOKING_STATUS.CANCELLED],
      rejected: byBooking[BOOKING_STATUS.REJECTED],
    },
    reviews: {
      total: published.count + hidden.count,
      published: published.count,
      hidden: hidden.count,
      // Average of PUBLISHED reviews only (hidden ones are not counted in ratings anywhere).
      averageRating: published.count > 0 ? round2(published.ratingSum / published.count) : null,
    },
  };
};

// ---------------------------------------------------------------------------
// 2. Booking analytics
// ---------------------------------------------------------------------------

const BOOKING_DEFAULT_DAYS = 30;
const maxDaysFor = (groupBy) => (groupBy === 'day' ? 366 : 1830);

const getBookingAnalytics = async ({ dateFrom, dateTo, status, groupBy = 'day' } = {}) => {
  const range = resolveRange({ dateFrom, dateTo }, { defaultDays: BOOKING_DEFAULT_DAYS, maxDays: maxDaysFor(groupBy) });
  const match = { ...rangeMatch('createdAt', range) };
  if (status) match.status = status;

  const [row] = await Booking.aggregate([
    { $match: match },
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        series: [
          { $group: { _id: { period: periodExpr(groupBy), status: '$status' }, count: { $sum: 1 } } },
          { $sort: { '_id.period': 1 } },
        ],
      },
    },
  ]);

  const statuses = Object.values(BOOKING_STATUS);
  const byStatus = zeroFilled(statuses, row.byStatus);
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);

  // Only periods that actually have bookings are listed (empty periods are not invented).
  const periods = new Map();
  row.series.forEach(({ _id, count }) => {
    if (!periods.has(_id.period)) periods.set(_id.period, { period: _id.period, total: 0, byStatus: zeroFilled(statuses, []) });
    const entry = periods.get(_id.period);
    entry.total += count;
    entry.byStatus[_id.status] = count;
  });

  const completed = byStatus[BOOKING_STATUS.COMPLETED];
  const cancelled = byStatus[BOOKING_STATUS.CANCELLED];
  return {
    range: { ...rangeInfo(range, groupBy), basis: 'createdAt', status: status || null },
    totals: { total, byStatus },
    completedVsCancelled: {
      completed,
      cancelled,
      completedShare: ratio(completed, completed + cancelled),
      cancelledShare: ratio(cancelled, completed + cancelled),
    },
    series: [...periods.values()],
  };
};

// ---------------------------------------------------------------------------
// 3. Provider analytics
// ---------------------------------------------------------------------------

const PROVIDER_DEFAULT_DAYS = 365;

const getProviderAnalytics = async ({ dateFrom, dateTo, groupBy = 'month' } = {}) => {
  const range = resolveRange({ dateFrom, dateTo }, { defaultDays: PROVIDER_DEFAULT_DAYS, maxDays: maxDaysFor(groupBy) });

  const [[row], providerAccounts] = await Promise.all([
    ProviderProfile.aggregate([
      {
        $facet: {
          byVerification: [{ $group: { _id: '$verificationStatus', count: { $sum: 1 } } }],
          byActive: [{ $group: { _id: '$isActive', count: { $sum: 1 } } }],
          byAvailability: [{ $group: { _id: '$isAvailable', count: { $sum: 1 } } }],
          registrations: [
            { $match: rangeMatch('createdAt', range) },
            { $group: { _id: periodExpr(groupBy), count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    User.countDocuments({ role: ROLES.PROVIDER }),
  ]);

  const byVerification = zeroFilled(Object.values(VERIFICATION_STATUS), row.byVerification);
  const flag = (rows, value) => (rows.find((r) => r._id === value) || { count: 0 }).count;
  const profiles = Object.values(byVerification).reduce((a, b) => a + b, 0);

  return {
    range: { ...rangeInfo(range, groupBy), basis: 'profile createdAt' },
    // Current totals (not limited by the date range).
    totals: { providerAccounts, profiles },
    byVerification,
    byAccountStatus: { active: flag(row.byActive, true), inactive: flag(row.byActive, false) },
    byAvailability: { available: flag(row.byAvailability, true), unavailable: flag(row.byAvailability, false) },
    registrations: {
      total: row.registrations.reduce((n, r) => n + r.count, 0),
      series: row.registrations.map((r) => ({ period: r._id, count: r.count })),
    },
  };
};

// ---------------------------------------------------------------------------
// 4. Service analytics
// ---------------------------------------------------------------------------

const TOP_FIELDS = 'title isActive provider category averageRating totalReviews';
const presentTop = (s) => ({
  _id: s._id,
  title: s.title,
  isActive: s.isActive,
  category: s.category ? { _id: s.category._id, name: s.category.name } : null,
  provider: s.provider ? { _id: s.provider._id, businessName: s.provider.businessName } : null,
  averageRating: s.averageRating,
  totalReviews: s.totalReviews,
});

const topServices = (filter, sort, limit) =>
  Service.find(filter)
    .select(TOP_FIELDS)
    .sort({ ...sort, _id: 1 })
    .limit(limit)
    .populate('category', 'name')
    .populate('provider', 'businessName')
    .lean()
    .then((rows) => rows.map(presentTop));

const getServiceAnalytics = async ({ limit = 5, minReviews = 3 } = {}) => {
  const [perCategory, categories, mostReviewed, highestRated] = await Promise.all([
    Service.aggregate([
      { $group: { _id: '$category', total: { $sum: 1 }, active: { $sum: { $cond: ['$isActive', 1, 0] } } } },
    ]),
    ServiceCategory.find().select('name isActive').lean(),
    topServices({ totalReviews: { $gt: 0 } }, { totalReviews: -1, averageRating: -1 }, limit),
    topServices({ totalReviews: { $gte: minReviews } }, { averageRating: -1, totalReviews: -1 }, limit),
  ]);

  const counts = new Map(perCategory.map((r) => [String(r._id), r]));
  const byCategory = categories
    .map((c) => {
      const r = counts.get(String(c._id)) || { total: 0, active: 0 };
      return { categoryId: c._id, name: c.name, categoryActive: c.isActive, total: r.total, active: r.active, inactive: r.total - r.active };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const total = perCategory.reduce((n, r) => n + r.total, 0);
  const active = perCategory.reduce((n, r) => n + r.active, 0);
  return {
    totals: { total, active, inactive: total - active },
    byCategory,
    mostReviewed,
    // Only services with at least `minReviews` published reviews, so one 5-star review
    // cannot outrank a service with a long, strong track record.
    highestRated: { minReviews, services: highestRated },
  };
};

// ---------------------------------------------------------------------------
// 5. Review analytics
// ---------------------------------------------------------------------------

const getReviewAnalytics = async ({ dateFrom, dateTo } = {}) => {
  const range = resolveRange({ dateFrom, dateTo }, {}); // open range unless dates are sent
  const [row] = await Review.aggregate([
    { $match: rangeMatch('createdAt', range) },
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        distribution: [
          { $match: { status: REVIEW_STATUS.PUBLISHED } },
          { $group: { _id: '$rating', count: { $sum: 1 } } },
        ],
      },
    },
  ]);

  const moderation = zeroFilled(Object.values(REVIEW_STATUS), row.byStatus);
  const distribution = zeroFilled([1, 2, 3, 4, 5], row.distribution);
  const published = moderation[REVIEW_STATUS.PUBLISHED];
  const ratingSum = Object.entries(distribution).reduce((n, [stars, count]) => n + Number(stars) * count, 0);

  return {
    range: { ...rangeInfo(range), basis: 'createdAt' },
    totals: { total: published + moderation[REVIEW_STATUS.HIDDEN], published, hidden: moderation[REVIEW_STATUS.HIDDEN] },
    averageRating: published > 0 ? round2(ratingSum / published) : null, // published reviews only
    distribution, // published reviews only
    moderation,
  };
};

// ---------------------------------------------------------------------------
// 6. Recent activity (whitelisted fields only)
// ---------------------------------------------------------------------------

const RECENT = {
  users: { model: User, select: 'name role isActive createdAt', populate: [] },
  providers: { model: ProviderProfile, select: 'businessName verificationStatus isActive isAvailable createdAt', populate: [] },
  services: {
    model: Service,
    select: 'title isActive basePrice priceType provider category createdAt',
    populate: [['category', 'name'], ['provider', 'businessName']],
  },
  bookings: {
    model: Booking,
    select: 'status bookingDate preferredTime agreedPrice serviceSnapshot.title serviceSnapshot.providerBusinessName createdAt',
    populate: [],
  },
  reviews: {
    model: Review,
    select: 'rating status serviceTitle provider createdAt',
    populate: [['provider', 'businessName']],
  },
};

const recentOf = async ({ model, select, populate }, pagination) => {
  let query = model.find().select(select).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit);
  populate.forEach(([path, fields]) => { query = query.populate(path, fields); });
  const [items, total] = await Promise.all([query.lean(), model.countDocuments()]);
  return { items, pagination: buildPaginationMeta(pagination, total) };
};

const getRecentActivity = async ({ type, page, limit } = {}) => {
  const pagination = getPagination({ page, limit });
  const types = type ? [type] : RECENT_TYPES;
  const entries = await Promise.all(types.map(async (t) => [t, await recentOf(RECENT[t], pagination)]));
  return Object.fromEntries(entries);
};

module.exports = {
  getOverview,
  getBookingAnalytics,
  getProviderAnalytics,
  getServiceAnalytics,
  getReviewAnalytics,
  getRecentActivity,
};
