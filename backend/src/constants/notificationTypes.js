const NOTIFICATION_TYPES = Object.freeze({
  BOOKING_RECEIVED: 'booking_received', // provider: a customer sent a new booking request
  BOOKING_ACCEPTED: 'booking_accepted', // customer
  BOOKING_REJECTED: 'booking_rejected', // customer
  BOOKING_CANCELLED: 'booking_cancelled', // the other party (both, when an admin cancels)
  BOOKING_STATUS_CHANGED: 'booking_status_changed', // customer: e.g. work has started
  BOOKING_COMPLETED: 'booking_completed', // customer (and the provider if an admin completed it)
  REVIEW_RECEIVED: 'review_received', // provider
  VERIFICATION_APPROVED: 'verification_approved', // provider
  VERIFICATION_REJECTED: 'verification_rejected', // provider
  ACCOUNT_ACTIVATED: 'account_activated', // provider
  ACCOUNT_DEACTIVATED: 'account_deactivated', // provider
});

module.exports = { NOTIFICATION_TYPES };
