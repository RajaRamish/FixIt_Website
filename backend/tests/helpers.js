// Test bootstrap. MUST be required before anything from src/ (it prepares process.env).
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/fixit_test';
// No secret is hardcoded: a throw-away one is generated per test run unless provided.
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('base64url');
process.env.BCRYPT_ROUNDS = '10';
process.env.RATE_LIMIT_MAX = '100000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.REGISTER_RATE_LIMIT_MAX = '1000';

const mongoose = require('mongoose');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const ServiceCategory = require('../src/models/ServiceCategory');
const { signToken } = require('../src/utils/token');
const { ROLES } = require('../src/constants/roles');

let server;
let baseUrl;

const start = async () => {
  // 1) Connect ONLY, and verify this is a test database before anything is built or deleted.
  //    (Connecting alone creates nothing; index builds happen later in connectDB().)
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  if (!/_test$/.test(mongoose.connection.name)) {
    const name = mongoose.connection.name;
    await mongoose.disconnect();
    throw new Error(`Refusing to run tests on database "${name}" (name must end with _test)`);
  }
  // 2) Start from an empty database, so leftovers of older runs can never break index builds.
  await mongoose.connection.dropDatabase();
  // 3) Build indexes exactly as the real server does, then serve the app on a random port.
  await connectDB();
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
};

const stop = async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await disconnectDB();
};

// request('POST', '/auth/login', { body, token }) -> { status, body }
const request = async (method, path, { body, token, headers: extraHeaders } = {}) => {
  const headers = { ...(extraHeaders || {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* non-JSON */ }
  return { status: response.status, body: json };
};

let counter = 0;
const createUser = async (role, overrides = {}) => {
  counter += 1;
  const user = await User.create({
    name: `Test ${role} ${counter}`,
    email: `${role}${counter}-${Date.now()}@example.com`,
    password: 'Password123',
    role,
    phone: '03001234567',
    ...overrides,
  });
  return { user, token: signToken(user._id) };
};

const createCategory = (name, extra = {}) => ServiceCategory.create({ name, ...extra });

const apiUrl = () => baseUrl;

module.exports = { start, stop, request, apiUrl, createUser, createCategory, ROLES, mongoose };
