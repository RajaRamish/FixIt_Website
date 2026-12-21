const VERIFICATION_STATUS = Object.freeze({
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
});

// Statuses an admin may SET. "pending" is only ever the initial state.
const ADMIN_SETTABLE_VERIFICATION = Object.freeze([
  VERIFICATION_STATUS.VERIFIED,
  VERIFICATION_STATUS.REJECTED,
]);

module.exports = { VERIFICATION_STATUS, ADMIN_SETTABLE_VERIFICATION };
