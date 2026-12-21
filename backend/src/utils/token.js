const jwt = require('jsonwebtoken');
const env = require('../config/env');

const ISSUER = 'fixit-api';
const ALGORITHM = 'HS256';

// The token carries only the user id (as "sub"). The role is always read from the
// database on each request, so a stale token can never grant outdated permissions.
const signToken = (userId) =>
  jwt.sign({}, env.jwtSecret, {
    subject: String(userId),
    issuer: ISSUER,
    algorithm: ALGORITHM,
    expiresIn: env.jwtExpiresIn,
  });

const verifyToken = (token) =>
  jwt.verify(token, env.jwtSecret, { issuer: ISSUER, algorithms: [ALGORITHM] });

module.exports = { signToken, verifyToken };
