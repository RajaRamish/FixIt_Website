const { validationResult, matchedData } = require('express-validator');
const ApiError = require('../utils/ApiError');

// Usage: router.post('/x', validate(rules), controller)
// On success, only fields that have a validation rule are exposed as req.validated
// (this whitelists input and blocks mass-assignment of unexpected fields).
const validate = (rules) => [
  ...rules,
  (req, res, next) => {
    const result = validationResult(req);
    if (!result.isEmpty()) {
      const errors = result.array({ onlyFirstError: true }).map((e) => ({
        field: e.path,
        message: e.msg,
      }));
      return next(new ApiError(400, 'Validation failed', errors));
    }
    req.validated = matchedData(req, { includeOptionals: false });
    return next();
  },
];

module.exports = validate;
