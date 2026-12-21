const path = require('path');
const dotenv = require('dotenv');

// Always load backend/.env, regardless of the directory the process starts from.
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const { buildAiConfig } = require('./ai');

const errors = [];

const readString = (name, { required = false, fallback } = {}) => {
  const value = (process.env[name] || '').trim();
  if (!value) {
    if (required) errors.push(`${name} is required`);
    return fallback;
  }
  return value;
};

const readInt = (name, { fallback, min, max }) => {
  const raw = (process.env[name] || '').trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    errors.push(`${name} must be an integer between ${min} and ${max}`);
    return fallback;
  }
  return value;
};

const nodeEnv = readString('NODE_ENV', { fallback: 'development' });
if (!['development', 'production', 'test'].includes(nodeEnv)) {
  errors.push('NODE_ENV must be one of: development, production, test');
}

const jwtSecret = readString('JWT_SECRET', { required: true });
if (jwtSecret && jwtSecret.length < 32) {
  errors.push('JWT_SECRET must be at least 32 characters long');
}

const jwtExpiresIn = readString('JWT_EXPIRES_IN', { fallback: '7d' });
if (!/^\d+[smhd]$/.test(jwtExpiresIn)) {
  errors.push('JWT_EXPIRES_IN must look like 30m, 12h or 7d');
}

const clientUrls = readString('CLIENT_URL', { fallback: 'http://localhost:5173' })
  .split(',')
  .map((url) => url.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// AI assistant (optional). Problems here never stop the marketplace: when AI is disabled or
// incomplete, only the /ai endpoints answer 503.
const { config: ai, errors: aiErrors } = buildAiConfig(process.env, { isProduction: nodeEnv === 'production' });
errors.push(...aiErrors);
if (ai.enabled && !ai.configured && nodeEnv !== 'test') {
  console.warn(`AI assistant is enabled but not configured. Missing: ${ai.missing.join(', ')}`);
}

const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isDevelopment: nodeEnv === 'development',
  port: readInt('PORT', { fallback: 5000, min: 1, max: 65535 }),
  mongoUri: readString('MONGO_URI', { required: true }),
  jwtSecret,
  jwtExpiresIn,
  clientUrls,
  bcryptRounds: readInt('BCRYPT_ROUNDS', { fallback: 12, min: 10, max: 14 }),
  rateLimitMax: readInt('RATE_LIMIT_MAX', { fallback: 300, min: 1, max: 100000 }),
  authRateLimitMax: readInt('AUTH_RATE_LIMIT_MAX', { fallback: 10, min: 1, max: 1000 }),
  registerRateLimitMax: readInt('REGISTER_RATE_LIMIT_MAX', { fallback: 20, min: 1, max: 1000 }),
  trustProxy: readInt('TRUST_PROXY', { fallback: 0, min: 0, max: 10 }),
  ai,
  // Only read by the admin seed script.
  adminSeed: Object.freeze({
    name: readString('ADMIN_NAME'),
    email: readString('ADMIN_EMAIL'),
    password: process.env.ADMIN_PASSWORD || '',
  }),
});

if (errors.length > 0) {
  console.error('\nInvalid environment configuration:');
  errors.forEach((message) => console.error(`  - ${message}`));
  console.error('\nCopy backend/.env.example to backend/.env and fix the values above.\n');
  process.exit(1);
}

module.exports = env;
