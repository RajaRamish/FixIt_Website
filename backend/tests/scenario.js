// Shared builders for the Module 5 / 6 tests, on top of tests/helpers.js.
const assert = require('node:assert/strict');
const h = require('./helpers');

const MISSING_ID = '64b7f0f0f0f0f0f0f0f0f0f0';

// "YYYY-MM-DD" N days from now in the business time zone (UTC+05:00).
const futureDate = (days = 1) => new Date(Date.now() + (5 * 60 + days * 24 * 60) * 60 * 1000).toISOString().slice(0, 10);

// Every call returns a different date/time so bookings never collide by accident.
let slotCounter = 0;
const nextSlot = () => {
  const n = slotCounter;
  slotCounter += 1;
  const minutes = 8 * 60 + (n % 600);
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return { bookingDate: futureDate(3 + Math.floor(n / 600)), preferredTime: `${hh}:${mm}` };
};

const verifiedProvider = async (admin, businessName, categories, { verify = true } = {}) => {
  const who = await h.createUser('provider');
  const res = await h.request('POST', '/providers/profile', {
    token: who.token,
    body: { businessName, serviceAreas: ['Rawalpindi'], categories: categories.map((c) => String(c._id)) },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const profileId = res.body.data.provider._id;
  if (verify) {
    const v = await h.request('PATCH', `/admin/providers/${profileId}/verification`, {
      token: admin.token,
      body: { verificationStatus: 'verified', note: 'ok' },
    });
    assert.equal(v.status, 200, JSON.stringify(v.body));
  }
  return { ...who, profileId };
};

const createService = async (provider, category, over = {}) => {
  const res = await h.request('POST', '/providers/services', {
    token: provider.token,
    body: {
      title: `Service ${Math.random().toString(36).slice(2, 8)}`,
      description: 'A helpful repair service for tests.',
      category: String(category._id),
      basePrice: 1500,
      priceType: 'fixed',
      estimatedDuration: 60,
      ...over,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.service;
};

const bookingBody = (serviceId, over = {}) => ({
  serviceId: String(serviceId),
  ...nextSlot(),
  address: 'House 12, Street 5, Satellite Town',
  city: 'Rawalpindi',
  ...over,
});

const placeBooking = (customer, serviceId, over = {}, headers) =>
  h.request('POST', '/bookings', { token: customer.token, body: bookingBody(serviceId, over), headers });

const mustPlace = async (customer, serviceId, over = {}) => {
  const res = await placeBooking(customer, serviceId, over);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.booking;
};

const providerSetStatus = (provider, bookingId, status, reason) =>
  h.request('PATCH', `/providers/bookings/${bookingId}/status`, {
    token: provider.token,
    body: reason === undefined ? { status } : { status, reason },
  });

// Walks a booking through the provider workflow: ['accepted', 'in_progress', 'completed'].
const advance = async (provider, bookingId, steps) => {
  for (const status of steps) {
    const res = await providerSetStatus(provider, bookingId, status);
    assert.equal(res.status, 200, `advance to ${status}: ${JSON.stringify(res.body)}`);
  }
};

const completedBooking = async (customer, provider, serviceId) => {
  const booking = await mustPlace(customer, serviceId);
  await advance(provider, booking._id, ['accepted', 'in_progress', 'completed']);
  return booking;
};

module.exports = {
  MISSING_ID,
  futureDate,
  nextSlot,
  verifiedProvider,
  createService,
  bookingBody,
  placeBooking,
  mustPlace,
  providerSetStatus,
  advance,
  completedBooking,
};
