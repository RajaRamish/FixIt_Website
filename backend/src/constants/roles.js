const ROLES = Object.freeze({
  CUSTOMER: 'customer',
  PROVIDER: 'provider',
  ADMIN: 'admin',
});

// Roles a person may choose for themselves at public registration.
// "admin" is intentionally excluded.
const PUBLIC_REGISTRATION_ROLES = Object.freeze([ROLES.CUSTOMER, ROLES.PROVIDER]);

module.exports = { ROLES, PUBLIC_REGISTRATION_ROLES };
