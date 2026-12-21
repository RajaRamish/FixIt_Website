const BOOKING_STATUS = Object.freeze({
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

// (There is deliberately no "confirmed" status: a provider accepting a request IS the
//  confirmation in this workflow.)

// Statuses from which a booking can still change.
const OPEN_STATUSES = Object.freeze([
  BOOKING_STATUS.PENDING,
  BOOKING_STATUS.ACCEPTED,
  BOOKING_STATUS.IN_PROGRESS,
]);

// Final states: a booking never leaves them (no re-opening).
const TERMINAL_STATUSES = Object.freeze([
  BOOKING_STATUS.REJECTED,
  BOOKING_STATUS.COMPLETED,
  BOOKING_STATUS.CANCELLED,
]);

// Who may move a booking from one status to another. A transition that is not listed
// here for the caller's role is refused (409), whatever the request says.
//
//   customer : cancel while the booking is pending or accepted
//   provider : accept / reject pending; start accepted; complete in-progress;
//              cancel an ACCEPTED booking (with a reason). In-progress work must be completed.
//   admin    : cancel any open booking, or force-complete an in-progress one
//              (dispute resolution). Always recorded as an admin override.
const ACTOR_TRANSITIONS = Object.freeze({
  customer: {
    [BOOKING_STATUS.PENDING]: [BOOKING_STATUS.CANCELLED],
    [BOOKING_STATUS.ACCEPTED]: [BOOKING_STATUS.CANCELLED],
  },
  provider: {
    [BOOKING_STATUS.PENDING]: [BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.REJECTED],
    [BOOKING_STATUS.ACCEPTED]: [BOOKING_STATUS.IN_PROGRESS, BOOKING_STATUS.CANCELLED],
    [BOOKING_STATUS.IN_PROGRESS]: [BOOKING_STATUS.COMPLETED],
  },
  admin: {
    [BOOKING_STATUS.PENDING]: [BOOKING_STATUS.CANCELLED],
    [BOOKING_STATUS.ACCEPTED]: [BOOKING_STATUS.CANCELLED],
    [BOOKING_STATUS.IN_PROGRESS]: [BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED],
  },
});

// Statuses the provider's contact phone is shown to the customer in.
const PROVIDER_CONTACT_VISIBLE_STATUSES = Object.freeze([
  BOOKING_STATUS.ACCEPTED,
  BOOKING_STATUS.IN_PROGRESS,
  BOOKING_STATUS.COMPLETED,
]);

module.exports = {
  BOOKING_STATUS,
  OPEN_STATUSES,
  TERMINAL_STATUSES,
  ACTOR_TRANSITIONS,
  PROVIDER_CONTACT_VISIBLE_STATUSES,
};
