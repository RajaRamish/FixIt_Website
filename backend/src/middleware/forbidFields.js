const ApiError = require('../utils/ApiError');

// Rejects (403) requests that try to send fields the caller is never allowed to set,
// instead of silently ignoring them. Usage: forbidFields(['verificationStatus'])
const forbidFields = (fields) => (req, res, next) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const sent = fields.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (sent.length > 0) {
    return next(
      new ApiError(
        403,
        `You are not allowed to modify: ${sent.join(', ')}`,
        sent.map((field) => ({ field, message: 'This field cannot be modified by you' }))
      )
    );
  }
  return next();
};

module.exports = forbidFields;
