const crypto = require('crypto');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Service = require('../models/Service');
const ServiceCategory = require('../models/ServiceCategory');
const ProviderProfile = require('../models/ProviderProfile');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const notificationService = require('./notificationService');
const escapeRegex = require('../utils/escapeRegex');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { toScheduledAt, validateSchedule } = require('../utils/bookingTime');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');
const { ROLES } = require('../constants/roles');
const {
  BOOKING_STATUS,
  TERMINAL_STATUSES,
  ACTOR_TRANSITIONS,
  PROVIDER_CONTACT_VISIBLE_STATUSES,
} = require('../constants/bookingStatus');

const SORTS = {
  '-createdAt': { createdAt: -1 },
  createdAt: { createdAt: 1 },
  '-bookingDate': { bookingDate: -1, preferredTime: -1 },
  bookingDate: { bookingDate: 1, preferredTime: 1 },
  '-scheduledAt': { scheduledAt: -1 },
  scheduledAt: { scheduledAt: 1 },
};

const DUPLICATE_MESSAGE = 'You already have an active booking for this service at this date and time';

const notFound = () => new ApiError(404, 'Booking not found');
const serviceUnavailable = () => new ApiError(404, 'Service not found or not available for booking');

// ---------------------------------------------------------------------------
// Presentation (what each role is allowed to see)
// ---------------------------------------------------------------------------

const populateCustomerView = (query) => query.populate('provider', 'businessName profileImage phone');
const populateProviderView = (query) => query.populate('customer', 'name');
const populateAdminView = (query) =>
  query
    .populate('customer', 'name email phone isActive')
    .populate('provider', 'businessName phone verificationStatus isActive')
    .populate('statusHistory.by', 'name role');

// The provider's phone is shared with the customer only once the booking is accepted.
const toCustomerView = (booking) => {
  const view = booking.toJSON();
  delete view.providerUser;
  if (view.provider && typeof view.provider === 'object' && !PROVIDER_CONTACT_VISIBLE_STATUSES.includes(view.status)) {
    delete view.provider.phone;
  }
  return view;
};

const toProviderView = (booking) => {
  const view = booking.toJSON();
  delete view.providerUser;
  return view;
};

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

const fingerprintOf = (data) =>
  crypto
    .createHash('sha256')
    .update(
      JSON.stringify([
        data.serviceId, data.bookingDate, data.preferredTime, data.address, data.city,
        data.contactName || '', data.contactPhone || '', data.notes || '',
      ])
    )
    .digest('hex');

// A customer can book only a service that is publicly bookable: the service, its category
// and its provider profile + account are all active, and the provider is verified.
const loadBookableService = async (serviceId) => {
  const service = await Service.findOne({ _id: serviceId, isActive: true });
  if (!service) throw serviceUnavailable();

  const [category, provider, providerUser] = await Promise.all([
    ServiceCategory.findOne({ _id: service.category, isActive: true }),
    ProviderProfile.findById(service.provider),
    User.findById(service.user).select('isActive role'),
  ]);

  const eligible =
    category &&
    provider &&
    provider.verificationStatus === VERIFICATION_STATUS.VERIFIED &&
    provider.isActive &&
    providerUser &&
    providerUser.isActive &&
    providerUser.role === ROLES.PROVIDER;
  if (!eligible) throw serviceUnavailable();

  if (!provider.isAvailable) {
    throw new ApiError(409, 'This provider is currently not accepting bookings');
  }
  return { service, category, provider };
};

const findReplay = async (customerId, idempotencyKey, fingerprint) => {
  const existing = await Booking.findOne({ customer: customerId, idempotencyKey });
  if (!existing) return null;
  if (existing.requestFingerprint !== fingerprint) {
    throw new ApiError(409, 'This Idempotency-Key was already used for a different booking request');
  }
  return existing;
};

const createBooking = async (user, data, idempotencyKey) => {
  const fingerprint = fingerprintOf(data);

  // Same key + same request = the same booking (safe to retry after a network failure).
  if (idempotencyKey) {
    const replay = await findReplay(user._id, idempotencyKey, fingerprint);
    if (replay) return { booking: toCustomerView(await populateCustomerView(Booking.findById(replay._id))), replayed: true };
  }

  const scheduleError = validateSchedule(data.bookingDate, data.preferredTime);
  if (scheduleError) {
    throw new ApiError(400, 'Validation failed', [{ field: 'bookingDate', message: scheduleError }]);
  }

  const contactPhone = data.contactPhone || user.phone;
  if (!contactPhone) {
    throw new ApiError(400, 'Validation failed', [{ field: 'contactPhone', message: 'A contact phone number is required' }]);
  }

  const { service, category, provider } = await loadBookableService(data.serviceId);
  const scheduledAt = toScheduledAt(data.bookingDate, data.preferredTime);

  let booking;
  try {
    booking = await Booking.create({
      customer: user._id,
      provider: provider._id,
      providerUser: service.user,
      service: service._id,
      serviceSnapshot: {
        title: service.title,
        categoryId: category._id,
        categoryName: category.name,
        priceType: service.priceType,
        estimatedDuration: service.estimatedDuration,
        providerBusinessName: provider.businessName,
      },
      agreedPrice: service.basePrice,
      bookingDate: data.bookingDate,
      preferredTime: data.preferredTime,
      scheduledAt,
      serviceAddress: { address: data.address, city: data.city },
      contactName: data.contactName || user.name,
      contactPhone,
      customerNotes: data.notes || undefined,
      status: BOOKING_STATUS.PENDING,
      statusHistory: [{ to: BOOKING_STATUS.PENDING, by: user._id, byRole: user.role, at: new Date() }],
      duplicateKey: `${user._id}:${service._id}:${scheduledAt.getTime()}`,
      idempotencyKey: idempotencyKey || undefined,
      requestFingerprint: idempotencyKey ? fingerprint : undefined,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      // MongoDB reports only ONE violated index, and which one is not guaranteed. So whenever
      // an Idempotency-Key was sent, first check whether this is a retry of a booking that
      // already exists (two simultaneous identical requests): return that booking.
      if (idempotencyKey) {
        const replay = await findReplay(user._id, idempotencyKey, fingerprint);
        if (replay) return { booking: toCustomerView(await populateCustomerView(Booking.findById(replay._id))), replayed: true };
      }
      throw new ApiError(409, DUPLICATE_MESSAGE);
    }
    throw error;
  }

  await notificationService.notifyBookingCreated(booking, user);

  return { booking: toCustomerView(await populateCustomerView(Booking.findById(booking._id))), replayed: false };
};

// ---------------------------------------------------------------------------
// Status transitions (one implementation for customer, provider and admin)
// ---------------------------------------------------------------------------

// `ownerFilter` is what makes this IDOR-safe: it always contains the caller's identity, so
// someone else's booking is simply "not found".
const MAX_TRANSITION_ATTEMPTS = 3;

const transition = async ({ ownerFilter, actor, to, note }) => {
  for (let attempt = 0; attempt < MAX_TRANSITION_ATTEMPTS; attempt += 1) {
    const booking = await Booking.findOne(ownerFilter); // eslint-disable-line no-await-in-loop
    if (!booking) throw notFound();

    const allowed = (ACTOR_TRANSITIONS[actor.role] || {})[booking.status] || [];
    if (!allowed.includes(to)) {
      throw new ApiError(409, `A booking that is "${booking.status}" cannot be changed to "${to}"`);
    }

    const now = new Date();
    const set = { status: to };
    const update = {
      $set: set,
      $push: {
        statusHistory: {
          from: booking.status,
          to,
          by: actor._id,
          byRole: actor.role,
          at: now,
          note: note || undefined,
          isAdminOverride: actor.role === ROLES.ADMIN,
        },
      },
    };
    if (to === BOOKING_STATUS.REJECTED) set.rejectionReason = note;
    if (to === BOOKING_STATUS.CANCELLED) {
      set.cancellationReason = note || undefined;
      set.cancelledBy = actor._id;
      set.cancelledByRole = actor.role;
    }
    // A finished booking frees its slot, so the customer may book the same time again.
    if (TERMINAL_STATUSES.includes(to)) update.$unset = { duplicateKey: 1 };

    // Atomic compare-and-set: only applies if nobody changed the status since we read it.
    const updated = await Booking.findOneAndUpdate( // eslint-disable-line no-await-in-loop
      { _id: booking._id, status: booking.status },
      update,
      { returnDocument: 'after', runValidators: true }
    );
    if (updated) {
      // Only the request that actually won the compare-and-set gets here, so each status
      // change is announced once (the notification service also de-duplicates by event).
      await notificationService.notifyBookingStatusChanged(updated, actor); // eslint-disable-line no-await-in-loop
      return updated;
    }
    // Someone else changed the booking between our read and our write (e.g. the provider accepted
    // while the customer was cancelling). Do not fail yet: re-read and decide again, because the
    // new status may still allow this action (cancel is valid from "pending" AND "accepted").
  }
  throw new ApiError(409, 'This booking was just updated by someone else. Reload it and try again');
};

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

const baseFilter = ({ status, dateFrom, dateTo }) => {
  const filter = {};
  if (status) filter.status = status;
  if (dateFrom || dateTo) {
    filter.bookingDate = {};
    if (dateFrom) filter.bookingDate.$gte = dateFrom;
    if (dateTo) filter.bookingDate.$lte = dateTo;
  }
  return filter;
};

const paginate = async (filter, { sort, page, limit }, decorate) => {
  const pagination = getPagination({ page, limit });
  const [bookings, total] = await Promise.all([
    decorate(
      Booking.find(filter)
        .sort({ ...(SORTS[sort] || SORTS['-createdAt']), _id: 1 }) // _id keeps pages stable
        .skip(pagination.skip)
        .limit(pagination.limit)
    ),
    Booking.countDocuments(filter),
  ]);
  return { bookings, pagination: buildPaginationMeta(pagination, total) };
};

// ---------------------------------------------------------------------------
// Customer
// ---------------------------------------------------------------------------

const listMine = async (user, params = {}) => {
  const filter = { ...baseFilter(params), customer: user._id };
  const { bookings, pagination } = await paginate(filter, params, populateCustomerView);
  return { bookings: bookings.map(toCustomerView), pagination };
};

const getMine = async (user, id) => {
  const booking = await populateCustomerView(Booking.findOne({ _id: id, customer: user._id }));
  if (!booking) throw notFound();
  return toCustomerView(booking);
};

const cancelMine = async (user, id, reason) => {
  const updated = await transition({
    ownerFilter: { _id: id, customer: user._id },
    actor: user,
    to: BOOKING_STATUS.CANCELLED,
    note: reason,
  });
  return getMine(user, updated._id);
};

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

const listForProvider = async (user, params = {}) => {
  const filter = { ...baseFilter(params), providerUser: user._id };
  const { bookings, pagination } = await paginate(filter, params, populateProviderView);
  return { bookings: bookings.map(toProviderView), pagination };
};

const getForProvider = async (user, id) => {
  const booking = await populateProviderView(Booking.findOne({ _id: id, providerUser: user._id }));
  if (!booking) throw notFound();
  return toProviderView(booking);
};

const updateStatusAsProvider = async (user, id, { status, reason }) => {
  const updated = await transition({
    ownerFilter: { _id: id, providerUser: user._id },
    actor: user,
    to: status,
    note: reason,
  });
  return getForProvider(user, updated._id);
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

const buildAdminSearch = async (q) => {
  const regex = { $regex: escapeRegex(q), $options: 'i' };
  const [customers, providers] = await Promise.all([
    User.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').limit(500),
    ProviderProfile.find({ businessName: regex }).select('_id').limit(500),
  ]);
  const or = [
    { 'serviceSnapshot.title': regex },
    { 'serviceSnapshot.providerBusinessName': regex },
    { contactName: regex },
    { contactPhone: regex },
    { 'serviceAddress.address': regex },
    { 'serviceAddress.city': regex },
    { customer: { $in: customers.map((c) => c._id) } },
    { provider: { $in: providers.map((p) => p._id) } },
  ];
  if (/^[0-9a-fA-F]{24}$/.test(q)) or.push({ _id: toObjectId(q) });
  return or;
};

const listAdmin = async (params = {}) => {
  const filter = baseFilter(params);
  if (params.customer) filter.customer = toObjectId(params.customer);
  if (params.provider) filter.provider = toObjectId(params.provider);
  if (params.service) filter.service = toObjectId(params.service);
  if (params.q) filter.$or = await buildAdminSearch(params.q);

  const { bookings, pagination } = await paginate(filter, params, populateAdminView);
  return { bookings: bookings.map((b) => b.toJSON()), pagination };
};

const getAdmin = async (id) => {
  const booking = await populateAdminView(Booking.findById(id));
  if (!booking) throw notFound();
  return booking.toJSON();
};

const updateStatusAsAdmin = async (admin, id, { status, note }) => {
  const updated = await transition({ ownerFilter: { _id: id }, actor: admin, to: status, note });
  return getAdmin(updated._id);
};

module.exports = {
  createBooking,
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
