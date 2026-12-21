// HTTP-level harness that needs NO database: the models used by the AI module and by the
// auth middleware are replaced with in-memory stand-ins, so the real Express app, middleware,
// validators, rate limiter, prompt builder, provider adapter and response validator all run.
const { mock } = require('node:test');

const makeUser = (role = 'customer', id = '64b7f0f0f0f0f0f0f0f0f0a1') => ({
  _id: id,
  role,
  isActive: true,
  changedPasswordAfter: () => false,
});

const chain = (result) => {
  const q = {
    select: () => q,
    sort: () => q,
    limit: () => q,
    lean: () => Promise.resolve(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
};

// `db` is mutable so each test can change what the "database" holds.
const installStubs = (db) => {
  const User = require('../src/models/User');
  const ServiceCategory = require('../src/models/ServiceCategory');
  const Service = require('../src/models/Service');
  const Booking = require('../src/models/Booking');

  mock.method(User, 'findById', async (id) => db.users[String(id)] || null);
  mock.method(ServiceCategory, 'find', () => {
    if (db.failCategories) return { select() { return this; }, sort() { return this; }, limit() { return this; }, lean: () => Promise.reject(new Error('boom')) };
    return chain(db.categories);
  });
  mock.method(Service, 'aggregate', async (pipeline) => {
    db.pipelines.push(pipeline);
    return db.services;
  });
  mock.method(Booking, 'find', (filter) => {
    db.bookingFilters.push(filter);
    return chain(db.bookings);
  });
};

const newDb = () => ({
  users: {},
  categories: [],
  services: [],
  bookings: [],
  pipelines: [],
  bookingFilters: [],
  failCategories: false,
});

// Raw rows in the shape the public aggregation pipeline returns.
const serviceRow = (over = {}) => ({
  _id: '64b7f0f0f0f0f0f0f0f0f001',
  title: 'Tap Leak Repair',
  description: 'Fixes leaking taps and pipes in kitchens and bathrooms.',
  basePrice: 1500,
  priceType: 'fixed',
  estimatedDuration: 60,
  averageRating: 4.5,
  totalReviews: 12,
  category: { _id: '64b7f0f0f0f0f0f0f0f0f0c1', name: 'Plumbing', slug: 'plumbing' },
  provider: {
    _id: '64b7f0f0f0f0f0f0f0f0f0b1',
    businessName: 'Ali Plumbers',
    serviceAreas: ['Rawalpindi'],
    experienceYears: 7,
    isAvailable: true,
    averageRating: 4.6,
    totalReviews: 30,
  },
  ...over,
});

const categoryRow = (over = {}) => ({
  _id: '64b7f0f0f0f0f0f0f0f0f0c1',
  name: 'Plumbing',
  slug: 'plumbing',
  description: 'Leak repair, pipe fitting, taps, geysers and drainage.',
  ...over,
});

module.exports = { makeUser, installStubs, newDb, serviceRow, categoryRow };
