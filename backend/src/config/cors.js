const cors = require('cors');
const env = require('./env');
const ApiError = require('../utils/ApiError');

const corsMiddleware = cors({
  origin(origin, callback) {
    // Non-browser clients (Postman, curl, PowerShell) send no Origin header.
    if (!origin) return callback(null, true);
    if (env.clientUrls.includes(origin)) return callback(null, true);
    return callback(new ApiError(403, 'Origin not allowed by CORS policy'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  // Idempotency-Key lets browsers safely retry POST /bookings (read by the booking controller).
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  credentials: false, // JWT travels in the Authorization header, not cookies
  maxAge: 600,
});

module.exports = corsMiddleware;
