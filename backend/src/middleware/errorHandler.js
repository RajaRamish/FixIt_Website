const mongoose = require('mongoose');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

// Converts known library errors into ApiError so every response has one shape.
const normalizeError = (err) => {
  if (err instanceof ApiError) return err;

  // Malformed / oversized JSON bodies (body-parser)
  if (err.type === 'entity.parse.failed') return new ApiError(400, 'Invalid JSON in request body');
  if (err.type === 'entity.too.large') return new ApiError(413, 'Request body is too large');

  if (err instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return new ApiError(400, 'Validation failed', errors);
  }

  if (err instanceof mongoose.Error.CastError) {
    return new ApiError(400, `Invalid value for "${err.path}"`);
  }

  // Duplicate key (unique index)
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    return new ApiError(409, `A record with this ${field} already exists`);
  }

  if (err.name === 'TokenExpiredError') return new ApiError(401, 'Token has expired, please log in again');
  if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
    return new ApiError(401, 'Invalid authentication token');
  }

  return null;
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const known = normalizeError(err);

  if (!known) {
    // Unexpected error: log details server-side, send nothing sensitive to the client.
    console.error(`[${new Date().toISOString()}] Unhandled error on ${req.method} ${req.originalUrl}:`, err);
  }

  const statusCode = known ? known.statusCode : 500;
  const body = {
    success: false,
    message: known ? known.message : 'Internal server error',
  };
  if (known && known.code) body.code = known.code; // optional machine-readable code (AI module)
  if (known && known.errors && known.errors.length > 0) body.errors = known.errors;
  if (!env.isProduction && !known) body.stack = err.stack;

  res.status(statusCode).json(body);
};

module.exports = errorHandler;
