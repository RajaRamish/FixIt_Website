// Module 8: Admin dashboard & analytics
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const s = require('./scenario');
const Booking = require('../src/models/Booking');
const Review = require('../src/models/Review');
const ProviderProfile = require('../src/models/ProviderProfile');
const Service = require('../src/models/Service');
const User = require('../src/models/User');
const { todayInBusinessZone } = require('../src/utils/dateRange');

const BASE = '/admin/dashboard';
const ENDPOINTS = ['overview', 'bookings', 'providers', 'services', 'reviews', 'recent-activity'];

let admin;
const get = (path, who) => h.request('GET', `${BASE}${path}`, { token: who && who.token });
const asAdmin = (path) => get(path, admin);
const status = (res, expected, label = '') => assert.equal(res.status, expected, `${label} ${JSON.stringify(res.body)}`);
const setCreatedAt = (Model, id, iso) => Model.collection.updateOne({ _id: new h.mongoose.Types.ObjectId(String(id)) }, { $set: { createdAt: new Date(iso) } });

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
});
after(h.stop);

describe('empty database', () => {
  test('overview contains zeros and a null average (nothing invented)', async () => {
    const res = await asAdmin('/overview');
    status(res, 200);
    const o = res.body.data.overview;
    assert.deepEqual(o.users, { total: 1, customers: 0, providers: 0, admins: 1 }); // only the admin who is asking
    assert.deepEqual(o.providers, { withProfile: 0, verified: 0, pendingVerification: 0, rejected: 0 });
    assert.deepEqual(o.services, { total: 0, active: 0, inactive: 0 });
    assert.deepEqual(o.categories, { total: 0, active: 0 });
    assert.deepEqual(o.bookings, { total: 0, pending: 0, accepted: 0, inProgress: 0, completed: 0, cancelled: 0, rejected: 0 });
    assert.deepEqual(o.reviews, { total: 0, published: 0, hidden: 0, averageRating: null });
  });

  test('booking, provider, service and review analytics are empty, not errors', async () => {
    const b = (await asAdmin('/bookings')).body.data.analytics;
    assert.equal(b.totals.total, 0);
    assert.deepEqual(b.series, []);
    assert.deepEqual(b.completedVsCancelled, { completed: 0, cancelled: 0, completedShare: null, cancelledShare: null });

    const p = (await asAdmin('/providers')).body.data.analytics;
    assert.deepEqual(p.byVerification, { pending: 0, verified: 0, rejected: 0 });
    assert.deepEqual(p.registrations, { total: 0, series: [] });

    const sv = (await asAdmin('/services')).body.data.analytics;
    assert.deepEqual(sv.totals, { total: 0, active: 0, inactive: 0 });
    assert.deepEqual([sv.byCategory, sv.mostReviewed, sv.highestRated.services], [[], [], []]);

    const r = (await asAdmin('/reviews')).body.data.analytics;
    assert.equal(r.averageRating, null);
    assert.deepEqual(r.distribution, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    assert.deepEqual(r.totals, { total: 0, published: 0, hidden: 0 });
  });

  test('recent activity has empty lists with valid pagination', async () => {
    const a = (await asAdmin('/recent-activity')).body.data.activity;
    assert.equal(a.users.items.length, 1);
    for (const key of ['providers', 'services', 'bookings', 'reviews']) {
      assert.deepEqual(a[key], { items: [], pagination: { page: 1, limit: 10, total: 0, pages: 1 } }, key);
    }
  });
});

describe('with controlled fixtures', () => {
  let c1; let c2; let c3;
  let pA; let pB; let pP; let pR;
  let plumbing; let electrical;
  let sA1; let sA2; let sB; let sP;

  before(async () => {
    c1 = await h.createUser('customer', { name: 'Customer One', email: 'secret.one@example.com' });
    c2 = await h.createUser('customer', { name: 'Customer Two' });
    c3 = await h.createUser('customer', { name: 'Customer Three' });
    plumbing = await h.createCategory('Plumbing');
    electrical = await h.createCategory('Electrical');
    await h.createCategory('Painting'); // a category with no services

    pA = await s.verifiedProvider(admin, 'Alpha Fixers', [plumbing]);
    pB = await s.verifiedProvider(admin, 'Beta Works', [plumbing, electrical]);
    pP = await s.verifiedProvider(admin, 'Gamma Pending', [plumbing], { verify: false });
    pR = await s.verifiedProvider(admin, 'Delta Rejected', [plumbing], { verify: false });
    status(await h.request('PATCH', `/admin/providers/${pR.profileId}/verification`, { token: admin.token, body: { verificationStatus: 'rejected', note: 'No documents' } }), 200);
    status(await h.request('PATCH', `/admin/providers/${pR.profileId}/status`, { token: admin.token, body: { isActive: false } }), 200);

    sA1 = await s.createService(pA, plumbing, { title: 'Pipe Leak Repair' });
    sA2 = await s.createService(pA, plumbing, { title: 'Tap Installation' });
    sB = await s.createService(pB, electrical, { title: 'Wiring Check' });
    sP = await s.createService(pP, plumbing, { title: 'Pending Service' });
    await Service.updateOne({ _id: sA2._id }, { $set: { isActive: false } });

    // ---- bookings ----
    const b1 = await s.completedBooking(c1, pA, sA1._id);
    const b2 = await s.completedBooking(c2, pA, sA1._id);
    const b3 = await s.completedBooking(c1, pB, sB._id);
    const b7 = await s.completedBooking(c3, pB, sB._id);
    const b4 = await s.mustPlace(c1, sA1._id);
    status(await h.request('PATCH', `/bookings/${b4._id}/cancel`, { token: c1.token, body: { reason: 'Changed my mind' } }), 200);
    const old = await s.mustPlace(c2, sB._id); // stays pending
    await s.mustPlace(c2, sA1._id); // pending (now)
    const rej = await s.mustPlace(c3, sA1._id);
    status(await s.providerSetStatus(pA, rej._id, 'rejected', 'Not available'), 200);
    const acc = await s.mustPlace(c3, sB._id);
    await s.advance(pB, acc._id, ['accepted']);

    await setCreatedAt(Booking, b1._id, '2025-03-10T07:00:00Z'); // 2025-03-10 12:00 PKT
    await setCreatedAt(Booking, b2._id, '2025-03-10T20:00:00Z'); // 2025-03-11 01:00 PKT (business-day boundary)
    await setCreatedAt(Booking, b3._id, '2025-03-11T08:00:00Z');
    await setCreatedAt(Booking, b4._id, '2025-03-11T09:00:00Z');
    await setCreatedAt(Booking, old._id, '2025-02-02T08:00:00Z');
    await setCreatedAt(Booking, b7._id, '2025-05-05T08:00:00Z');
    // rej / acc / the second pending booking keep "now"

    // ---- reviews ----
    const rv = async (who, booking, rating) => {
      const res = await h.request('POST', '/reviews', { token: who.token, body: { bookingId: booking._id, rating, comment: 'Private opinion text' } });
      status(res, 201);
      return res.body.data.review;
    };
    const r1 = await rv(c1, b1, 5);
    const r2 = await rv(c2, b2, 4);
    const r3 = await rv(c1, b3, 2);
    const r4 = await rv(c3, b7, 3);
    status(await h.request('PATCH', `/admin/reviews/${r3._id}/status`, { token: admin.token, body: { status: 'hidden', note: 'Spam content' } }), 200);
    await setCreatedAt(Review, r1._id, '2025-06-01T08:00:00Z');
    await setCreatedAt(Review, r2._id, '2025-06-15T08:00:00Z');
    await setCreatedAt(Review, r3._id, '2025-06-15T09:00:00Z');
    assert.ok(r4);

    // ---- provider registration dates ----
    await setCreatedAt(ProviderProfile, pA.profileId, '2025-01-15T08:00:00Z');
    await setCreatedAt(ProviderProfile, pB.profileId, '2025-01-20T08:00:00Z');
    await setCreatedAt(ProviderProfile, pP.profileId, '2025-03-05T08:00:00Z');
    await setCreatedAt(ProviderProfile, pR.profileId, '2025-03-06T08:00:00Z');
    assert.ok(sP);
  });

  describe('access control', () => {
    test('anonymous users get 401; customers and providers get 403 on every endpoint', async () => {
      for (const e of ENDPOINTS) {
        status(await get(`/${e}`), 401, `anon ${e}`);
        status(await get(`/${e}`, c1), 403, `customer ${e}`);
        status(await get(`/${e}`, pA), 403, `provider ${e}`);
        status(await asAdmin(`/${e}`), 200, `admin ${e}`);
      }
    });

    test('authorization is checked before validation (no information to non-admins)', async () => {
      status(await get('/bookings?groupBy=bogus', c1), 403);
      status(await get('/bookings?groupBy=bogus'), 401);
    });
  });

  describe('overview', () => {
    test('returns exact counts', async () => {
      const o = (await asAdmin('/overview')).body.data.overview;
      assert.deepEqual(o.users, { total: 8, customers: 3, providers: 4, admins: 1 });
      assert.deepEqual(o.providers, { withProfile: 4, verified: 2, pendingVerification: 1, rejected: 1 });
      assert.deepEqual(o.services, { total: 4, active: 3, inactive: 1 });
      assert.deepEqual(o.categories, { total: 3, active: 3 });
      assert.deepEqual(o.bookings, { total: 9, pending: 2, accepted: 1, inProgress: 0, completed: 4, cancelled: 1, rejected: 1 });
      assert.deepEqual(o.reviews, { total: 4, published: 3, hidden: 1, averageRating: 4 }); // (5+4+3)/3, the hidden 2-star is excluded
    });
  });

  describe('booking analytics', () => {
    test('groups by day in the business time zone (UTC+05:00)', async () => {
      const a = (await asAdmin('/bookings?dateFrom=2025-03-10&dateTo=2025-03-11&groupBy=day')).body.data.analytics;
      assert.equal(a.totals.total, 4);
      assert.deepEqual(a.series.map((p) => [p.period, p.total]), [['2025-03-10', 1], ['2025-03-11', 3]]);
      assert.equal(a.series[1].byStatus.completed, 2);
      assert.equal(a.series[1].byStatus.cancelled, 1);
      assert.equal(a.range.timezone, 'UTC+05:00');
    });

    test('date filters include the whole end day and exclude other days', async () => {
      const only11 = (await asAdmin('/bookings?dateFrom=2025-03-11&dateTo=2025-03-11')).body.data.analytics;
      assert.equal(only11.totals.total, 3); // 01:00 PKT booking belongs to the 11th, the 12:00 PKT one on the 10th does not
      const only10 = (await asAdmin('/bookings?dateFrom=2025-03-10&dateTo=2025-03-10')).body.data.analytics;
      assert.equal(only10.totals.total, 1);
      const none = (await asAdmin('/bookings?dateFrom=2024-01-01&dateTo=2024-01-31')).body.data.analytics;
      assert.equal(none.totals.total, 0);
      assert.deepEqual(none.series, []);
    });

    test('groups by week (ISO) and month', async () => {
      const week = (await asAdmin('/bookings?dateFrom=2025-03-01&dateTo=2025-03-31&groupBy=week')).body.data.analytics;
      assert.deepEqual(week.series.map((p) => [p.period, p.total]), [['2025-W11', 4]]);
      const month = (await asAdmin('/bookings?dateFrom=2025-01-01&dateTo=2025-12-31&groupBy=month')).body.data.analytics;
      assert.deepEqual(month.series.map((p) => [p.period, p.total]), [['2025-02', 1], ['2025-03', 4], ['2025-05', 1]]);
      assert.equal(month.totals.total, 6);
    });

    test('completed vs cancelled statistics', async () => {
      const a = (await asAdmin('/bookings?dateFrom=2025-01-01&dateTo=2025-12-31&groupBy=month')).body.data.analytics;
      assert.deepEqual(a.completedVsCancelled, { completed: 4, cancelled: 1, completedShare: 0.8, cancelledShare: 0.2 });
      assert.deepEqual(a.totals.byStatus, { pending: 1, accepted: 0, rejected: 0, in_progress: 0, completed: 4, cancelled: 1 });
    });

    test('status filter narrows totals and series', async () => {
      const a = (await asAdmin('/bookings?dateFrom=2025-01-01&dateTo=2025-12-31&status=completed&groupBy=month')).body.data.analytics;
      assert.equal(a.totals.total, 4);
      assert.equal(a.range.status, 'completed');
      assert.deepEqual(a.series.map((p) => [p.period, p.total]), [['2025-03', 3], ['2025-05', 1]]);
    });

    test('with no dates it uses the last 30 days (reported in the response)', async () => {
      const a = (await asAdmin('/bookings')).body.data.analytics;
      assert.equal(a.range.dateTo, todayInBusinessZone());
      assert.equal(a.range.groupBy, 'day');
      assert.equal(a.totals.total, 3); // the three bookings created "now" (the 2025 ones are outside the range)
    });
  });

  describe('provider analytics', () => {
    test('counts by verification status, account status and availability', async () => {
      const a = (await asAdmin('/providers?dateFrom=2025-01-01&dateTo=2025-03-31')).body.data.analytics;
      assert.deepEqual(a.byVerification, { pending: 1, verified: 2, rejected: 1 });
      assert.deepEqual(a.byAccountStatus, { active: 3, inactive: 1 });
      assert.deepEqual(a.byAvailability, { available: 4, unavailable: 0 });
      assert.deepEqual(a.totals, { providerAccounts: 4, profiles: 4 });
    });

    test('registration trend uses the profile creation dates', async () => {
      const a = (await asAdmin('/providers?dateFrom=2025-01-01&dateTo=2025-03-31&groupBy=month')).body.data.analytics;
      assert.equal(a.registrations.total, 4);
      assert.deepEqual(a.registrations.series, [{ period: '2025-01', count: 2 }, { period: '2025-03', count: 2 }]);
      const narrow = (await asAdmin('/providers?dateFrom=2025-03-01&dateTo=2025-03-31&groupBy=month')).body.data.analytics;
      assert.deepEqual(narrow.registrations.series, [{ period: '2025-03', count: 2 }]);
      assert.equal(narrow.byVerification.verified, 2, 'status counts are current totals, not limited by the range');
    });
  });

  describe('service analytics', () => {
    test('services by category (including categories with no services) and active/inactive', async () => {
      const a = (await asAdmin('/services')).body.data.analytics;
      assert.deepEqual(a.totals, { total: 4, active: 3, inactive: 1 });
      assert.deepEqual(a.byCategory.map((c) => [c.name, c.total, c.active, c.inactive]), [
        ['Plumbing', 3, 2, 1], ['Electrical', 1, 1, 0], ['Painting', 0, 0, 0],
      ]);
    });

    test('most reviewed counts published reviews only', async () => {
      const a = (await asAdmin('/services')).body.data.analytics;
      assert.deepEqual(a.mostReviewed.map((x) => [x.title, x.totalReviews, x.averageRating]), [
        ['Pipe Leak Repair', 2, 4.5], ['Wiring Check', 1, 3], // the hidden 2-star review on "Wiring Check" does not count
      ]);
      assert.equal(a.mostReviewed[0].provider.businessName, 'Alpha Fixers');
      assert.equal(a.mostReviewed[0].category.name, 'Plumbing');
    });

    test('highest rated needs the minimum number of reviews', async () => {
      assert.deepEqual((await asAdmin('/services')).body.data.analytics.highestRated, { minReviews: 3, services: [] });
      const two = (await asAdmin('/services?minReviews=2')).body.data.analytics.highestRated;
      assert.deepEqual(two.services.map((x) => x.title), ['Pipe Leak Repair']);
      const one = (await asAdmin('/services?minReviews=1&limit=1')).body.data.analytics.highestRated;
      assert.deepEqual(one.services.map((x) => x.title), ['Pipe Leak Repair']);
      const all = (await asAdmin('/services?minReviews=1')).body.data.analytics.highestRated;
      assert.deepEqual(all.services.map((x) => x.title), ['Pipe Leak Repair', 'Wiring Check']);
    });
  });

  describe('review analytics', () => {
    test('average, distribution and moderation counts (published ratings only)', async () => {
      const a = (await asAdmin('/reviews')).body.data.analytics;
      assert.equal(a.averageRating, 4);
      assert.deepEqual(a.distribution, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 1 });
      assert.deepEqual(a.totals, { total: 4, published: 3, hidden: 1 });
      assert.deepEqual(a.moderation, { published: 3, hidden: 1 });
      assert.equal(a.range.dateFrom, null);
    });

    test('date filter applies to the review creation date', async () => {
      const a = (await asAdmin('/reviews?dateFrom=2025-06-01&dateTo=2025-06-30')).body.data.analytics;
      assert.equal(a.averageRating, 4.5);
      assert.deepEqual(a.distribution, { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 });
      assert.deepEqual(a.totals, { total: 3, published: 2, hidden: 1 });
      const none = (await asAdmin('/reviews?dateFrom=2020-01-01&dateTo=2020-01-31')).body.data.analytics;
      assert.equal(none.averageRating, null);
    });
  });

  describe('recent activity', () => {
    test('returns every section, newest first, with pagination', async () => {
      const a = (await asAdmin('/recent-activity?limit=3')).body.data.activity;
      assert.deepEqual(Object.keys(a).sort(), ['bookings', 'providers', 'reviews', 'services', 'users']);
      assert.equal(a.users.pagination.total, 8);
      assert.equal(a.bookings.pagination.total, 9);
      assert.equal(a.reviews.pagination.total, 4);
      assert.equal(a.services.pagination.total, 4);
      assert.equal(a.providers.pagination.total, 4);
      const times = a.users.items.map((u) => new Date(u.createdAt).getTime());
      assert.deepEqual(times, [...times].sort((x, y) => y - x));
    });

    test('type narrows to one section; pages do not overlap', async () => {
      const p1 = (await asAdmin('/recent-activity?type=users&limit=3&page=1')).body.data.activity;
      const p2 = (await asAdmin('/recent-activity?type=users&limit=3&page=2')).body.data.activity;
      const p3 = (await asAdmin('/recent-activity?type=users&limit=3&page=3')).body.data.activity;
      assert.deepEqual(Object.keys(p1), ['users']);
      assert.deepEqual(p1.users.pagination, { page: 1, limit: 3, total: 8, pages: 3 });
      const ids = [...p1.users.items, ...p2.users.items, ...p3.users.items].map((u) => String(u._id));
      assert.equal(ids.length, 8);
      assert.equal(new Set(ids).size, 8);
      const beyond = (await asAdmin('/recent-activity?type=users&limit=3&page=9')).body.data.activity;
      assert.deepEqual(beyond.users.items, []);
    });

    test('items expose only whitelisted fields', async () => {
      const a = (await asAdmin('/recent-activity?limit=50')).body.data.activity;
      const keys = (items) => [...new Set(items.flatMap((i) => Object.keys(i)))].sort();
      assert.deepEqual(keys(a.users.items), ['_id', 'createdAt', 'isActive', 'name', 'role']);
      assert.deepEqual(keys(a.providers.items), ['_id', 'businessName', 'createdAt', 'isActive', 'isAvailable', 'verificationStatus']);
      assert.deepEqual(keys(a.services.items), ['_id', 'basePrice', 'category', 'createdAt', 'isActive', 'priceType', 'provider', 'title']);
      assert.deepEqual(keys(a.bookings.items), ['_id', 'agreedPrice', 'bookingDate', 'createdAt', 'preferredTime', 'serviceSnapshot', 'status']);
      assert.deepEqual(keys(a.reviews.items), ['_id', 'createdAt', 'provider', 'rating', 'serviceTitle', 'status']);
    });
  });

  describe('sensitive data', () => {
    test('no endpoint exposes passwords, tokens, e-mails, phone numbers, addresses or review text', async () => {
      const forbidden = /password|token|email|secret\.one|@example\.com|03001234567|contactPhone|contactName|serviceAddress|customerNotes|Satellite Town|Private opinion text|passwordChangedAt|idempotency|duplicateKey/i;
      for (const e of ENDPOINTS) {
        const res = await asAdmin(`/${e}${e === 'recent-activity' ? '?limit=50' : ''}`);
        status(res, 200);
        assert.doesNotMatch(JSON.stringify(res.body), forbidden, e);
      }
    });
  });

  describe('invalid parameters', () => {
    test('are rejected with 400 and a clear message', async () => {
      const bad = [
        '/bookings?dateFrom=2025-02-31', '/bookings?dateFrom=abc', '/bookings?dateTo=2025-13-01', '/bookings?dateFrom=2025-03-10&dateTo=2025-03-01',
        '/bookings?groupBy=year', '/bookings?status=bogus', '/bookings?status[$ne]=completed', '/bookings?dateFrom=2025-01-01&dateFrom=2025-01-02',
        '/bookings?dateFrom=2023-01-01&dateTo=2025-12-31&groupBy=day', // longer than 366 days per day-bucket
        '/bookings?dateFrom=2010-01-01&dateTo=2025-12-31&groupBy=month', // longer than 5 years
        '/providers?groupBy=hour', '/providers?dateFrom=x', '/providers?dateFrom=2020-01-01&dateTo=2025-12-31&groupBy=day',
        '/reviews?dateTo=nonsense', '/reviews?dateFrom=2025-06-10&dateTo=2025-06-01',
        '/services?limit=0', '/services?limit=21', '/services?minReviews=0', '/services?minReviews=abc', '/services?limit[$gt]=1',
        '/recent-activity?type=passwords', '/recent-activity?type[$ne]=users', '/recent-activity?page=0', '/recent-activity?page=abc', '/recent-activity?limit=0', '/recent-activity?limit=51',
      ];
      for (const path of bad) {
        const res = await asAdmin(path);
        status(res, 400, path);
        assert.equal(res.body.success, false);
      }
    });

    test('the date-range error names the field', async () => {
      const res = await asAdmin('/bookings?dateFrom=2025-03-10&dateTo=2025-03-01');
      assert.equal(res.body.errors[0].field, 'dateFrom');
    });
  });

  describe('response format and indexes', () => {
    test('every endpoint answers { success: true, data }', async () => {
      for (const e of ENDPOINTS) {
        const res = await asAdmin(`/${e}`);
        assert.equal(res.body.success, true);
        assert.equal(typeof res.body.data, 'object');
      }
    });

    test('indexes that the dashboard relies on exist', async () => {
      const has = async (Model, key) => (await Model.listIndexes()).some((i) => JSON.stringify(i.key) === JSON.stringify(key));
      assert.ok(await has(Booking, { createdAt: -1, status: 1 }));
      assert.ok(await has(Review, { createdAt: -1 }));
      assert.ok(await has(Service, { totalReviews: -1, averageRating: -1 }));
      assert.ok(await has(User, { createdAt: -1 }));
      assert.ok(await has(User, { role: 1 }));
    });

    test('the dashboard does not change any data', async () => {
      const before = [await User.countDocuments(), await Booking.countDocuments(), await Review.countDocuments()];
      for (const e of ENDPOINTS) await asAdmin(`/${e}`);
      assert.deepEqual([await User.countDocuments(), await Booking.countDocuments(), await Review.countDocuments()], before);
    });
  });
});
