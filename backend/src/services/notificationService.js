// In-app notifications only (no e-mail / SMS / push).
//
// This file depends on models and constants ONLY (never on the booking / review / provider
// services), so those services can import it without creating a circular dependency.
//
// Every `notify*` function is "fire and forget": a failure here is logged and swallowed,
// because a missing notification must never undo or fail the booking / review / admin action
// that caused it.
const Notification = require('../models/Notification');
const ProviderProfile = require('../models/ProviderProfile');
const ApiError = require('../utils/ApiError');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { ROLES } = require('../constants/roles');
const { BOOKING_STATUS } = require('../constants/bookingStatus');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');
const { NOTIFICATION_TYPES: T } = require('../constants/notificationTypes');

const notFound = () => new ApiError(404, 'Notification not found');

const clip = (text, max) => {
  const value = String(text || '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

// ---------------------------------------------------------------------------
// Core: create one notification, once per dedupeKey
// ---------------------------------------------------------------------------

// Returns the new notification, or null when this event was already notified.
const createOnce = async ({ recipient, type, title, message, booking, service, dedupeKey }) => {
  try {
    return await Notification.create({
      recipient,
      type,
      title,
      message: clip(message, 500),
      booking: booking || undefined,
      service: service || undefined,
      dedupeKey,
    });
  } catch (error) {
    if (error && error.code === 11000) return null; // same event, same recipient: already sent
    throw error;
  }
};

const safely = async (label, work) => {
  try {
    await work();
  } catch (error) {
    console.error(`[notifications] could not create "${label}" notification:`, error.message);
  }
};

const notifyAll = (label, items) => safely(label, () => Promise.all(items.map(createOnce)));

// ---------------------------------------------------------------------------
// Events (called by the existing workflows)
// ---------------------------------------------------------------------------

const when = (booking) => `${booking.bookingDate} at ${booking.preferredTime}`;
const titleOf = (booking) => (booking.serviceSnapshot && booking.serviceSnapshot.title) || 'your service';

// Provider: a customer sent a booking request.
const notifyBookingCreated = (booking, customer) =>
  notifyAll('booking_received', [
    {
      recipient: booking.providerUser,
      type: T.BOOKING_RECEIVED,
      title: 'New booking request',
      message: `${(customer && customer.name) || 'A customer'} requested "${titleOf(booking)}" on ${when(booking)}.`,
      booking: booking._id,
      service: booking.service,
      dedupeKey: `booking:${booking._id}:created:${booking.providerUser}`,
    },
  ]);

// A booking moved to `booking.status` (the new status), done by `actor`.
const notifyBookingStatusChanged = (booking, actor) => {
  const to = booking.status;
  const byAdmin = actor && actor.role === ROLES.ADMIN;
  const byCustomer = actor && actor.role === ROLES.CUSTOMER;
  const base = { booking: booking._id, service: booking.service };
  const name = titleOf(booking);
  const key = (recipient) => `booking:${booking._id}:${to}:${recipient}`;
  const reasonOf = (text) => (text ? ` Reason: ${text}` : '');

  const toCustomer = (type, title, message) => ({
    ...base, recipient: booking.customer, type, title, message, dedupeKey: key(booking.customer),
  });
  const toProvider = (type, title, message) => ({
    ...base, recipient: booking.providerUser, type, title, message, dedupeKey: key(booking.providerUser),
  });

  let items = [];
  switch (to) {
    case BOOKING_STATUS.ACCEPTED:
      items = [toCustomer(T.BOOKING_ACCEPTED, 'Booking accepted', `Your booking for "${name}" on ${when(booking)} was accepted.`)];
      break;
    case BOOKING_STATUS.REJECTED:
      items = [
        toCustomer(T.BOOKING_REJECTED, 'Booking rejected', `Your booking for "${name}" on ${when(booking)} was rejected.${reasonOf(booking.rejectionReason)}`),
      ];
      break;
    case BOOKING_STATUS.CANCELLED: {
      const reason = reasonOf(booking.cancellationReason);
      if (byCustomer) {
        items = [toProvider(T.BOOKING_CANCELLED, 'Booking cancelled', `The customer cancelled the booking for "${name}" on ${when(booking)}.${reason}`)];
      } else if (byAdmin) {
        items = [
          toCustomer(T.BOOKING_CANCELLED, 'Booking cancelled', `Your booking for "${name}" on ${when(booking)} was cancelled by an administrator.${reason}`),
          toProvider(T.BOOKING_CANCELLED, 'Booking cancelled', `The booking for "${name}" on ${when(booking)} was cancelled by an administrator.${reason}`),
        ];
      } else {
        items = [toCustomer(T.BOOKING_CANCELLED, 'Booking cancelled', `The provider cancelled your booking for "${name}" on ${when(booking)}.${reason}`)];
      }
      break;
    }
    case BOOKING_STATUS.COMPLETED:
      items = [toCustomer(T.BOOKING_COMPLETED, 'Booking completed', `Your booking for "${name}" was marked as completed. You can now leave a review.`)];
      if (byAdmin) {
        items.push(toProvider(T.BOOKING_COMPLETED, 'Booking completed', `An administrator marked the booking for "${name}" as completed.`));
      }
      break;
    default: // in_progress (and any future status)
      items = [toCustomer(T.BOOKING_STATUS_CHANGED, 'Booking status updated', `Your booking for "${name}" is now ${String(to).replace(/_/g, ' ')}.`)];
  }
  return notifyAll(`booking_${to}`, items);
};

// Provider: a customer reviewed one of their bookings.
const notifyReviewReceived = (review) =>
  safely('review_received', async () => {
    const profile = await ProviderProfile.findById(review.provider).select('user');
    if (!profile) return;
    await createOnce({
      recipient: profile.user,
      type: T.REVIEW_RECEIVED,
      title: 'New review received',
      message: `You received a ${review.rating}-star review for "${review.serviceTitle}".`,
      booking: review.booking,
      service: review.service,
      dedupeKey: `review:${review._id}:received`,
    });
  });

// Provider: an admin approved / rejected the verification. Called only when the decision changed.
// `previousUpdatedAt` is the profile's updatedAt BEFORE this decision: two admins deciding at
// the same moment both start from the same value, so they produce the same event key.
const notifyVerificationDecision = (profile, previousUpdatedAt) => {
  const approved = profile.verificationStatus === VERIFICATION_STATUS.VERIFIED;
  const at = new Date(previousUpdatedAt || 0).getTime();
  const note = profile.verificationNote ? ` Note from the admin team: ${profile.verificationNote}` : '';
  return notifyAll('verification', [
    {
      recipient: profile.user,
      type: approved ? T.VERIFICATION_APPROVED : T.VERIFICATION_REJECTED,
      title: approved ? 'Your account was verified' : 'Verification was not approved',
      message: approved
        ? 'Your provider account has been verified. Customers can now find and book your services.'
        : `Your provider verification was not approved.${note}`,
      dedupeKey: `verification:${profile._id}:${profile.verificationStatus}:${at}`,
    },
  ]);
};

// Provider: an admin activated / deactivated the account. Called only when the state changed.
const notifyAccountStatusChanged = (profile, previousUpdatedAt) => {
  const active = profile.isActive === true;
  const at = new Date(previousUpdatedAt || 0).getTime();
  return notifyAll('account_status', [
    {
      recipient: profile.user,
      type: active ? T.ACCOUNT_ACTIVATED : T.ACCOUNT_DEACTIVATED,
      title: active ? 'Account activated' : 'Account deactivated',
      message: active
        ? 'Your provider account has been activated. You can log in and receive bookings again.'
        : 'Your provider account has been deactivated by an administrator.',
      dedupeKey: `account:${profile._id}:${active ? 'activated' : 'deactivated'}:${at}`,
    },
  ]);
};

// ---------------------------------------------------------------------------
// User-facing operations (every query contains the caller's id: an ID that belongs to
// someone else is simply "not found")
// ---------------------------------------------------------------------------

const list = async (user, { isRead, type, page, limit } = {}) => {
  const filter = { recipient: user._id };
  if (isRead !== undefined) filter.isRead = isRead === 'true';
  if (type) filter.type = type;

  const pagination = getPagination({ page, limit });
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: user._id, isRead: false }),
  ]);
  return {
    notifications: notifications.map((n) => n.toJSON()),
    unreadCount,
    pagination: buildPaginationMeta(pagination, total),
  };
};

const unreadCount = (user) => Notification.countDocuments({ recipient: user._id, isRead: false });

const markRead = async (user, id) => {
  // Only flips an unread notification, so readAt keeps the time it was FIRST read.
  const updated = await Notification.findOneAndUpdate(
    { _id: id, recipient: user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (updated) return updated.toJSON();

  const existing = await Notification.findOne({ _id: id, recipient: user._id });
  if (!existing) throw notFound();
  return existing.toJSON(); // already read: nothing to change (idempotent)
};

const markAllRead = async (user) => {
  const result = await Notification.updateMany(
    { recipient: user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return { updated: result.modifiedCount };
};

const remove = async (user, id) => {
  const deleted = await Notification.findOneAndDelete({ _id: id, recipient: user._id });
  if (!deleted) throw notFound();
};

// ---------------------------------------------------------------------------
// Admin: system statistics only. Never titles, messages or recipients.
// ---------------------------------------------------------------------------

const adminStats = async () => {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [row] = await Notification.aggregate([
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              unread: { $sum: { $cond: ['$isRead', 0, 1] } },
              last24Hours: { $sum: { $cond: [{ $gte: ['$createdAt', dayAgo] }, 1, 0] } },
              last7Days: { $sum: { $cond: [{ $gte: ['$createdAt', weekAgo] }, 1, 0] } },
            },
          },
        ],
        byType: [{ $group: { _id: '$type', count: { $sum: 1 } } }],
      },
    },
  ]);
  const totals = row.totals[0] || { total: 0, unread: 0, last24Hours: 0, last7Days: 0 };
  const byType = {};
  Object.values(T).forEach((type) => { byType[type] = 0; });
  row.byType.forEach((entry) => { byType[entry._id] = entry.count; });
  return {
    total: totals.total,
    unread: totals.unread,
    read: totals.total - totals.unread,
    last24Hours: totals.last24Hours,
    last7Days: totals.last7Days,
    byType,
  };
};

module.exports = {
  notifyBookingCreated,
  notifyBookingStatusChanged,
  notifyReviewReceived,
  notifyVerificationDecision,
  notifyAccountStatusChanged,
  list,
  unreadCount,
  markRead,
  markAllRead,
  remove,
  adminStats,
};
