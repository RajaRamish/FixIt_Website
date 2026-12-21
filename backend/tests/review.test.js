// Module 6: Reviews & Ratings
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const s = require('./scenario');
const Review = require('../src/models/Review');

const { MISSING_ID } = s;
let admin;
let c1;
let c2;
let c3;
let pA; // verified provider
let pB; // verified provider
let pPending; // unverified provider
let plumbing;
let svcA1;
let svcA2;
let svcB;
let svcPending;

const get = (path, who) => h.request('GET', path, { token: who && who.token });
const send = (method, path, who, body) => h.request(method, path, { token: who && who.token, body });
const status = (res, expected, label = '') => assert.equal(res.status, expected, `${label} ${JSON.stringify(res.body)}`);

const review = (who, bookingId, rating, comment) =>
  h.request('POST', '/reviews', { token: who.token, body: comment === undefined ? { bookingId, rating } : { bookingId, rating, comment } });

// A completed booking for `who` with `provider`'s `svc`, then a review of it.
const reviewed = async (who, provider, svc, rating, comment) => {
  const booking = await s.completedBooking(who, provider, svc._id);
  const res = await review(who, booking._id, rating, comment);
  status(res, 201);
  return { booking, review: res.body.data.review };
};

const providerStats = async (provider) => {
  const p = (await get('/providers/me', provider)).body.data.provider;
  return { average: p.averageRating, total: p.totalReviews };
};
const serviceStats = async (svc) => {
  const sv = (await get(`/services/${svc._id}`)).body.data.service;
  return { average: sv.averageRating, total: sv.totalReviews };
};
// Ground truth, computed directly from the database.
const truth = async (field, id) => {
  const docs = await Review.find({ [field]: id, status: 'published' }).lean();
  const total = docs.length;
  const average = total === 0 ? 0 : Math.round((docs.reduce((n, r) => n + r.rating, 0) / total) * 100) / 100;
  return { average, total };
};

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
  c1 = await h.createUser('customer', { name: 'Customer One' });
  c2 = await h.createUser('customer', { name: 'Customer Two', email: 'private.two@example.com' });
  c3 = await h.createUser('customer', { name: 'Single' });
  plumbing = await h.createCategory('Plumbing');
  pA = await s.verifiedProvider(admin, 'Alpha Fixers', [plumbing]);
  pB = await s.verifiedProvider(admin, 'Beta Works', [plumbing]);
  pPending = await s.verifiedProvider(admin, 'Gamma Pending', [plumbing], { verify: false });
  svcA1 = await s.createService(pA, plumbing, { title: 'Pipe Leak Repair' });
  svcA2 = await s.createService(pA, plumbing, { title: 'Tap Installation' });
  svcB = await s.createService(pB, plumbing, { title: 'Bathroom Fitting' });
  svcPending = await s.createService(pPending, plumbing, { title: 'Pending Service' });
});
after(h.stop);

describe('creating a review', () => {
  test('requires a customer account (401 anonymous, 403 provider/admin)', async () => {
    const body = { bookingId: MISSING_ID, rating: 5 };
    status(await h.request('POST', '/reviews', { body }), 401);
    status(await h.request('POST', '/reviews', { token: pA.token, body }), 403);
    status(await h.request('POST', '/reviews', { token: admin.token, body }), 403);
  });

  test('reviews a completed booking (201); provider and service come from the booking', async () => {
    const booking = await s.completedBooking(c1, pA, svcA1._id);
    const res = await review(c1, booking._id, 5, 'Excellent work, very professional.');
    status(res, 201);
    const r = res.body.data.review;
    assert.equal(r.rating, 5);
    assert.equal(r.comment, 'Excellent work, very professional.');
    assert.equal(r.customer, String(c1.user._id));
    assert.equal(r.provider, pA.profileId);
    assert.equal(r.service, svcA1._id);
    assert.equal(r.booking, booking._id);
    assert.equal(r.serviceTitle, 'Pipe Leak Repair');
    assert.equal(r.status, 'published');
  });

  test('a rating without text is allowed', async () => {
    const booking = await s.completedBooking(c1, pA, svcA1._id);
    const res = await review(c1, booking._id, 4);
    status(res, 201);
    assert.equal(res.body.data.review.comment, undefined);
  });

  test('pending, accepted, in-progress, rejected and cancelled bookings cannot be reviewed (409)', async () => {
    const pending = await s.mustPlace(c1, svcA1._id);
    status(await review(c1, pending._id, 5, 'Too early to review'), 409, 'pending');

    const accepted = await s.mustPlace(c1, svcA1._id);
    await s.advance(pA, accepted._id, ['accepted']);
    status(await review(c1, accepted._id, 5), 409, 'accepted');

    const inProgress = await s.mustPlace(c1, svcA1._id);
    await s.advance(pA, inProgress._id, ['accepted', 'in_progress']);
    status(await review(c1, inProgress._id, 5), 409, 'in_progress');

    const rejected = await s.mustPlace(c1, svcA1._id);
    await s.providerSetStatus(pA, rejected._id, 'rejected', 'Sorry, busy');
    status(await review(c1, rejected._id, 5), 409, 'rejected');

    const cancelled = await s.mustPlace(c1, svcA1._id);
    await h.request('PATCH', `/bookings/${cancelled._id}/cancel`, { token: c1.token, body: {} });
    status(await review(c1, cancelled._id, 5), 409, 'cancelled');

    assert.equal(await Review.countDocuments({ booking: { $in: [pending._id, accepted._id, inProgress._id, rejected._id, cancelled._id] } }), 0);
  });

  test('a booking can only be reviewed once (409), even with simultaneous requests', async () => {
    const booking = await s.completedBooking(c1, pA, svcA1._id);
    status(await review(c1, booking._id, 5, 'First review'), 201);
    status(await review(c1, booking._id, 1, 'Second review'), 409);

    const other = await s.completedBooking(c1, pA, svcA1._id);
    const results = await Promise.all(Array.from({ length: 6 }, () => review(c1, other._id, 5, 'Same time review')));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
    assert.equal(await Review.countDocuments({ booking: other._id }), 1);
  });

  test('another customer\'s booking cannot be reviewed: 404, not 403 (IDOR)', async () => {
    const booking = await s.completedBooking(c1, pA, svcA1._id);
    status(await review(c2, booking._id, 1, 'I never used this service'), 404);
    assert.equal(await Review.countDocuments({ booking: booking._id }), 0);
    status(await review(c1, MISSING_ID, 5), 404);
  });

  test('invalid input is rejected (400)', async () => {
    const booking = await s.completedBooking(c1, pA, svcA1._id);
    const id = booking._id;
    const bad = [
      {},
      { bookingId: id },
      { bookingId: id, rating: 0 },
      { bookingId: id, rating: 6 },
      { bookingId: id, rating: -1 },
      { bookingId: id, rating: 4.5 },
      { bookingId: id, rating: '5' },
      { bookingId: id, rating: null },
      { bookingId: id, rating: [5] },
      { bookingId: id, rating: { $gt: 0 } },
      { bookingId: id, rating: 5, comment: 'ab' },
      { bookingId: id, rating: 5, comment: 'x'.repeat(1001) },
      { bookingId: id, rating: 5, comment: '<script>alert(1)</script>' },
      { bookingId: id, rating: 5, comment: { $ne: '' } },
      { bookingId: id, rating: 5, comment: 12345 },
      { rating: 5 },
      { bookingId: 'abc', rating: 5 },
      { bookingId: { $ne: null }, rating: 5 },
      { bookingId: [id], rating: 5 },
    ];
    for (const body of bad) {
      status(await h.request('POST', '/reviews', { token: c1.token, body }), 400, JSON.stringify(body).slice(0, 90));
    }
    assert.equal(await Review.countDocuments({ booking: id }), 0);
  });

  test('ownership, moderation and rating fields cannot be sent (403)', async () => {
    const booking = await s.completedBooking(c1, pA, svcA1._id);
    for (const extra of [
      { customer: String(c2.user._id) }, { provider: pB.profileId }, { service: svcB._id },
      { status: 'hidden' }, { moderationNote: 'x' }, { averageRating: 5 }, { totalReviews: 999 }, { editedAt: '2030-01-01' },
    ]) {
      const res = await h.request('POST', '/reviews', { token: c1.token, body: { bookingId: booking._id, rating: 5, ...extra } });
      status(res, 403, JSON.stringify(extra));
    }
    assert.equal(await Review.countDocuments({ booking: booking._id }), 0);
  });
});

describe('rating aggregation', () => {
  let provider;
  let svc1;
  let svc2;
  let rA; // review ids
  let rB;
  let rC;

  before(async () => {
    provider = await s.verifiedProvider(admin, 'Aggregate Co', [plumbing]);
    svc1 = await s.createService(provider, plumbing, { title: 'Aggregate Service One' });
    svc2 = await s.createService(provider, plumbing, { title: 'Aggregate Service Two' });
  });

  test('starts at zero', async () => {
    assert.deepEqual(await providerStats(provider), { average: 0, total: 0 });
    assert.deepEqual(await serviceStats(svc1), { average: 0, total: 0 });
  });

  test('is recalculated when reviews are created (provider and service separately)', async () => {
    rA = (await reviewed(c1, provider, svc1, 5, 'Great job')).review._id;
    assert.deepEqual(await providerStats(provider), { average: 5, total: 1 });
    rB = (await reviewed(c2, provider, svc1, 4, 'Good job')).review._id;
    rC = (await reviewed(c3, provider, svc2, 4, 'Fine job')).review._id;
    assert.deepEqual(await providerStats(provider), { average: 4.33, total: 3 }); // (5+4+4)/3 rounded
    assert.deepEqual(await serviceStats(svc1), { average: 4.5, total: 2 });
    assert.deepEqual(await serviceStats(svc2), { average: 4, total: 1 });
  });

  test('is recalculated when a review is edited', async () => {
    status(await send('PUT', `/reviews/${rA}`, c1, { rating: 1 }), 200);
    assert.deepEqual(await providerStats(provider), { average: 3, total: 3 });
    assert.deepEqual(await serviceStats(svc1), { average: 2.5, total: 2 });
    status(await send('PUT', `/reviews/${rA}`, c1, { rating: 5 }), 200);
    assert.deepEqual(await providerStats(provider), { average: 4.33, total: 3 });
  });

  test('is recalculated when an admin hides and restores a review', async () => {
    status(await send('PATCH', `/admin/reviews/${rB}/status`, admin, { status: 'hidden', note: 'Contains personal data' }), 200);
    assert.deepEqual(await providerStats(provider), { average: 4.5, total: 2 });
    assert.deepEqual(await serviceStats(svc1), { average: 5, total: 1 });
    status(await send('PATCH', `/admin/reviews/${rB}/status`, admin, { status: 'published' }), 200);
    assert.deepEqual(await providerStats(provider), { average: 4.33, total: 3 });
  });

  test('is recalculated when reviews are deleted (customer, and admin after hiding)', async () => {
    status(await send('DELETE', `/reviews/${rC}`, c3), 200);
    assert.deepEqual(await providerStats(provider), { average: 4.5, total: 2 });
    assert.deepEqual(await serviceStats(svc2), { average: 0, total: 0 });
    await send('PATCH', `/admin/reviews/${rB}/status`, admin, { status: 'hidden', note: 'Spam content' });
    status(await send('DELETE', `/admin/reviews/${rB}`, admin), 200);
    assert.deepEqual(await providerStats(provider), { average: 5, total: 1 });
    assert.deepEqual(await serviceStats(svc1), { average: 5, total: 1 });
  });

  test('stays correct when many reviews are written at the same moment', async () => {
    const customers = await Promise.all(Array.from({ length: 8 }, () => h.createUser('customer')));
    const bookings = [];
    for (const customer of customers) bookings.push(await s.completedBooking(customer, provider, svc2._id)); // eslint-disable-line no-await-in-loop
    const ratings = [5, 4, 3, 2, 1, 5, 4, 3];
    const results = await Promise.all(bookings.map((b, i) => review(customers[i], b._id, ratings[i], 'Concurrent review text')));
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.status)));

    const expectedProvider = await truth('provider', provider.profileId);
    const expectedService = await truth('service', svc2._id);
    assert.deepEqual(await providerStats(provider), expectedProvider);
    assert.deepEqual(await serviceStats(svc2), expectedService);
    assert.equal(expectedProvider.total, 9); // 1 earlier + 8 now
  });

  test('providers and customers cannot write rating fields anywhere (403)', async () => {
    status(await send('PUT', '/providers/me', provider, { averageRating: 5 }), 403);
    status(await send('PUT', '/providers/me', provider, { totalReviews: 100 }), 403);
    status(await send('POST', '/providers/profile', provider, { averageRating: 5 }), 403);
    status(await send('PUT', `/providers/services/${svc1._id}`, provider, { averageRating: 5 }), 403);
    status(await send('POST', '/providers/services', provider, { totalReviews: 5 }), 403);
    assert.deepEqual(await providerStats(provider), await truth('provider', provider.profileId));
  });
});

describe('customer: own reviews', () => {
  let mine;
  let mineBooking;

  before(async () => {
    const r = await reviewed(c2, pB, svcB, 3, 'It was okay, nothing special.');
    mine = r.review;
    mineBooking = r.booking;
    await reviewed(c2, pA, svcA2, 5, 'A second review, so pagination has two pages');
  });

  test('lists only the customer\'s own reviews, with pagination and filters', async () => {
    const res = await get('/reviews/my?limit=50', c2);
    status(res, 200);
    assert.ok(res.body.data.reviews.length > 0);
    assert.ok(res.body.data.reviews.every((r) => r.customer === String(c2.user._id)));
    assert.ok(res.body.data.reviews.some((r) => r._id === mine._id));
    const page = await get('/reviews/my?limit=1&page=2', c2);
    assert.equal(page.body.data.reviews.length, 1);
    assert.ok(page.body.pagination.pages >= 2);
    const byRating = await get('/reviews/my?rating=3&limit=50', c2);
    assert.ok(byRating.body.data.reviews.every((r) => r.rating === 3));
    status(await get('/reviews/my?rating=9', c2), 400);
    status(await get('/reviews/my?sort=password', c2), 400);
    status(await get('/reviews/my'), 401);
    status(await get('/reviews/my', pA), 403);
  });

  test('updates the rating and text; edits are marked', async () => {
    const res = await send('PUT', `/reviews/${mine._id}`, c2, { rating: 4, comment: 'Updated: it was good after all.' });
    status(res, 200);
    assert.equal(res.body.data.review.rating, 4);
    assert.equal(res.body.data.review.comment, 'Updated: it was good after all.');
    assert.ok(res.body.data.review.editedAt);
    status(await send('PUT', `/reviews/${mine._id}`, c2, { comment: 'Only the text changes' }), 200);
    const cleared = await send('PUT', `/reviews/${mine._id}`, c2, { comment: '' });
    status(cleared, 200);
    assert.equal(cleared.body.data.review.comment, undefined);
    assert.equal(cleared.body.data.review.rating, 4);
    await send('PUT', `/reviews/${mine._id}`, c2, { rating: 3, comment: 'It was okay, nothing special.' });
  });

  test('rejects invalid or empty updates (400) and protected fields (403)', async () => {
    for (const body of [{}, { rating: 0 }, { rating: 7 }, { rating: '3' }, { comment: 'ab' }, { comment: '<b>x</b>' }, { rating: { $gt: 1 } }]) {
      status(await send('PUT', `/reviews/${mine._id}`, c2, body), 400, JSON.stringify(body));
    }
    for (const extra of [{ status: 'hidden' }, { booking: mineBooking._id }, { provider: pA.profileId }, { customer: String(c1.user._id) }, { averageRating: 5 }]) {
      status(await send('PUT', `/reviews/${mine._id}`, c2, { rating: 3, ...extra }), 403, JSON.stringify(extra));
    }
    status(await send('PUT', '/reviews/abc', c2, { rating: 3 }), 400);
  });

  test('another customer cannot edit or delete it: 404 (IDOR)', async () => {
    status(await send('PUT', `/reviews/${mine._id}`, c1, { rating: 1 }), 404);
    status(await send('DELETE', `/reviews/${mine._id}`, c1), 404);
    status(await send('PUT', `/reviews/${MISSING_ID}`, c2, { rating: 1 }), 404);
    const still = await Review.findById(mine._id).lean();
    assert.equal(still.rating, 3);
  });

  test('providers and admins cannot edit or delete customer reviews (403)', async () => {
    for (const who of [pA, pB, admin]) {
      status(await send('PUT', `/reviews/${mine._id}`, who, { rating: 1 }), 403);
      status(await send('DELETE', `/reviews/${mine._id}`, who), 403);
    }
    status(await send('PUT', `/reviews/${mine._id}`, null, { rating: 1 }), 401);
    status(await send('DELETE', `/reviews/${mine._id}`, null), 401);
    assert.equal((await Review.findById(mine._id).lean()).rating, 3);
  });

  test('edits are refused after the edit window (409)', async () => {
    const old = (await reviewed(c1, pB, svcB, 5, 'An old review of mine')).review;
    // createdAt is immutable in Mongoose, so back-date it through the raw collection.
    await Review.collection.updateOne(
      { _id: new h.mongoose.Types.ObjectId(old._id) },
      { $set: { createdAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) } }
    );
    status(await send('PUT', `/reviews/${old._id}`, c1, { rating: 1 }), 409);
    status(await send('DELETE', `/reviews/${old._id}`, c1), 200); // deleting is still allowed
  });

  test('a review hidden by an admin cannot be edited or deleted by its author (409)', async () => {
    const r = (await reviewed(c1, pB, svcB, 1, 'Terrible, and rude words here')).review;
    await send('PATCH', `/admin/reviews/${r._id}/status`, admin, { status: 'hidden', note: 'Abusive language' });
    status(await send('PUT', `/reviews/${r._id}`, c1, { rating: 5 }), 409);
    status(await send('DELETE', `/reviews/${r._id}`, c1), 409);
    const mineList = await get('/reviews/my?limit=50', c1);
    const own = mineList.body.data.reviews.find((x) => x._id === r._id);
    assert.equal(own.status, 'hidden'); // the author can see that it was hidden, and why
    assert.equal(own.moderationNote, 'Abusive language');
  });

  test('deletes own review (200), then it is gone (404)', async () => {
    const r = (await reviewed(c3, pB, svcB, 2, 'Not very good at all')).review;
    status(await send('DELETE', `/reviews/${r._id}`, c3), 200);
    status(await send('DELETE', `/reviews/${r._id}`, c3), 404);
    status(await send('DELETE', '/reviews/abc', c3), 400);
    assert.equal(await Review.countDocuments({ _id: r._id }), 0);
  });
});

describe('public reviews', () => {
  let provider;
  let svcX;
  let svcY;
  let reviews;

  before(async () => {
    provider = await s.verifiedProvider(admin, 'Public Reviews Co', [plumbing]);
    svcX = await s.createService(provider, plumbing, { title: 'Service X' });
    svcY = await s.createService(provider, plumbing, { title: 'Service Y' });
    const cs = [c1, c2, c3, await h.createUser('customer', { name: 'Zed Mohammad Khan' })];
    reviews = [];
    const plan = [[cs[0], svcX, 5, 'Five stars from Customer One'], [cs[1], svcX, 3, 'Three stars from Customer Two'],
      [cs[2], svcY, 1, 'One star from Single'], [cs[3], svcY, 4, 'Four stars from Zed']];
    for (const [who, svc, rating, text] of plan) {
      reviews.push((await reviewed(who, provider, svc, rating, text)).review); // eslint-disable-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 15)); // distinct createdAt values
    }
  });

  test('anyone can read a provider\'s reviews, with a summary (200)', async () => {
    const res = await get(`/providers/${provider.profileId}/reviews`);
    status(res, 200);
    assert.equal(res.body.data.reviews.length, 4);
    assert.equal(res.body.data.provider.businessName, 'Public Reviews Co');
    assert.equal(res.body.data.summary.totalReviews, 4);
    assert.equal(res.body.data.summary.averageRating, 3.25);
    assert.deepEqual(res.body.data.summary.distribution, { 1: 1, 2: 0, 3: 1, 4: 1, 5: 1 });
    assert.equal(res.body.pagination.total, 4);
  });

  test('exposes only safe reviewer information', async () => {
    const res = await get(`/providers/${provider.profileId}/reviews?limit=50`);
    const names = res.body.data.reviews.map((r) => r.reviewer).sort();
    assert.deepEqual(names, ['Customer O.', 'Customer T.', 'Single', 'Zed K.']);
    const raw = JSON.stringify(res.body);
    for (const leaked of ['private.two@example.com', 'email', 'moderat', 'customer"', String(c1.user._id)]) {
      assert.ok(!raw.includes(leaked), `public response must not contain "${leaked}"`);
    }
    assert.ok(res.body.data.reviews.every((r) => r.service.title && r.rating && r.createdAt));
  });

  test('sorts newest, oldest, highest and lowest rated first', async () => {
    const ratings = async (sort) => (await get(`/providers/${provider.profileId}/reviews?sort=${sort}`)).body.data.reviews.map((r) => r.rating);
    assert.deepEqual(await ratings('newest'), [4, 1, 3, 5]);
    assert.deepEqual(await ratings('oldest'), [5, 3, 1, 4]);
    assert.deepEqual(await ratings('highest'), [5, 4, 3, 1]);
    assert.deepEqual(await ratings('lowest'), [1, 3, 4, 5]);
    const defaultSort = (await get(`/providers/${provider.profileId}/reviews`)).body.data.reviews.map((r) => r.rating);
    assert.deepEqual(defaultSort, [4, 1, 3, 5]);
  });

  test('filters by rating and service, and paginates', async () => {
    const byRating = await get(`/providers/${provider.profileId}/reviews?rating=3`);
    assert.deepEqual(byRating.body.data.reviews.map((r) => r.rating), [3]);
    const byService = await get(`/providers/${provider.profileId}/reviews?service=${svcY._id}`);
    assert.equal(byService.body.data.reviews.length, 2);
    assert.ok(byService.body.data.reviews.every((r) => r.service.title === 'Service Y'));
    const p1 = await get(`/providers/${provider.profileId}/reviews?limit=3&page=1&sort=oldest`);
    const p2 = await get(`/providers/${provider.profileId}/reviews?limit=3&page=2&sort=oldest`);
    assert.equal(p1.body.data.reviews.length, 3);
    assert.equal(p2.body.data.reviews.length, 1);
    assert.equal(p1.body.pagination.pages, 2);
    assert.equal(p1.body.data.summary.totalReviews, 4, 'the summary covers all reviews, not just the page');
  });

  test('rejects invalid query parameters and ids (400/404)', async () => {
    const base = `/providers/${provider.profileId}/reviews`;
    for (const qs of ['rating=0', 'rating=6', 'rating=abc', 'sort=random', 'limit=0', 'limit=999', 'page=0', 'service=abc', 'rating=1&rating=2', 'sort[$ne]=x']) {
      status(await get(`${base}?${qs}`), 400, qs);
    }
    status(await get('/providers/abc/reviews'), 400);
    status(await get(`/providers/${MISSING_ID}/reviews`), 404);
  });

  test('reviews of a service are public too, with their own summary', async () => {
    const res = await get(`/services/${svcX._id}/reviews`);
    status(res, 200);
    assert.equal(res.body.data.reviews.length, 2);
    assert.equal(res.body.data.service.title, 'Service X');
    assert.equal(res.body.data.summary.averageRating, 4);
    assert.equal(res.body.data.summary.totalReviews, 2);
    const best = await get(`/services/${svcY._id}/reviews?sort=highest`);
    assert.deepEqual(best.body.data.reviews.map((r) => r.rating), [4, 1]);
    status(await get(`/services/${svcX._id}/reviews?sort=nope`), 400);
    status(await get('/services/abc/reviews'), 400);
    status(await get(`/services/${MISSING_ID}/reviews`), 404);
  });

  test('hidden reviews are not visible and not counted', async () => {
    const lowest = reviews[2]; // the 1-star review
    await send('PATCH', `/admin/reviews/${lowest._id}/status`, admin, { status: 'hidden', note: 'Abusive wording' });
    const res = await get(`/providers/${provider.profileId}/reviews?limit=50`);
    assert.equal(res.body.data.reviews.length, 3);
    assert.ok(!res.body.data.reviews.some((r) => r._id === lowest._id));
    assert.equal(res.body.data.summary.averageRating, 4);
    const svc = await get(`/services/${svcY._id}/reviews`);
    assert.equal(svc.body.data.reviews.length, 1);
    await send('PATCH', `/admin/reviews/${lowest._id}/status`, admin, { status: 'published' });
    assert.equal((await get(`/providers/${provider.profileId}/reviews?limit=50`)).body.data.reviews.length, 4);
  });

  test('reviews of providers and services that are not public return 404', async () => {
    // Unverified provider
    const pend = await get(`/providers/${pPending.profileId}/reviews`);
    status(pend, 404);
    status(await get(`/services/${svcPending._id}/reviews`), 404);
    // Deactivated service
    status(await send('PATCH', `/providers/services/${svcX._id}/status`, provider, { isActive: false }), 200);
    status(await get(`/services/${svcX._id}/reviews`), 404);
    await send('PATCH', `/providers/services/${svcX._id}/status`, provider, { isActive: true });
    // Deactivated provider account
    await send('PATCH', `/admin/providers/${provider.profileId}/status`, admin, { isActive: false });
    status(await get(`/providers/${provider.profileId}/reviews`), 404);
    status(await get(`/services/${svcY._id}/reviews`), 404);
    await send('PATCH', `/admin/providers/${provider.profileId}/status`, admin, { isActive: true });
    status(await get(`/providers/${provider.profileId}/reviews`), 200);
  });
});

describe('provider: own reviews', () => {
  let provider;
  let other;
  let svc;
  let r1;

  before(async () => {
    provider = await s.verifiedProvider(admin, 'Own Reviews Co', [plumbing]);
    other = await s.verifiedProvider(admin, 'Someone Else Co', [plumbing]);
    svc = await s.createService(provider, plumbing, { title: 'Own Service' });
    const otherSvc = await s.createService(other, plumbing, { title: 'Other Service' });
    r1 = (await reviewed(c1, provider, svc, 4, 'Good work on my pipes')).review;
    await reviewed(c2, other, otherSvc, 2, 'Meh, not for this provider');
  });

  test('a provider sees only reviews of their own profile', async () => {
    const res = await get('/providers/reviews', provider);
    status(res, 200);
    assert.equal(res.body.data.reviews.length, 1);
    assert.equal(res.body.data.reviews[0]._id, r1._id);
    assert.equal(res.body.data.summary.totalReviews, 1);
    assert.ok(res.body.data.reviews[0].booking);
    assert.equal(res.body.data.reviews[0].customer, undefined);
    assert.equal(res.body.data.reviews[0].reviewer, 'Customer O.');
    const rating = await get('/providers/reviews?rating=2', provider);
    assert.equal(rating.body.data.reviews.length, 0);
    status(await get('/providers/reviews?limit=0', provider), 400);
  });

  test('anonymous (401), customers and admins (403); providers without a profile get 404', async () => {
    status(await get('/providers/reviews'), 401);
    status(await get('/providers/reviews', c1), 403);
    status(await get('/providers/reviews', admin), 403);
    const noProfile = await h.createUser('provider');
    status(await get('/providers/reviews', noProfile), 404);
  });

  test('a provider can never edit, delete, hide or rate a review (403)', async () => {
    status(await send('PUT', `/reviews/${r1._id}`, provider, { rating: 5 }), 403);
    status(await send('DELETE', `/reviews/${r1._id}`, provider), 403);
    status(await send('PATCH', `/admin/reviews/${r1._id}/status`, provider, { status: 'hidden', note: 'unfair review' }), 403);
    status(await send('DELETE', `/admin/reviews/${r1._id}`, provider), 403);
    status(await send('POST', '/reviews', provider, { bookingId: MISSING_ID, rating: 5 }), 403);
    const stored = await Review.findById(r1._id).lean();
    assert.equal(stored.rating, 4);
    assert.equal(stored.status, 'published');
  });
});

describe('admin: moderation', () => {
  let target;
  let targetBooking;

  before(async () => {
    const r = await reviewed(c3, pB, svcB, 2, 'Original wording that must never be rewritten');
    target = r.review;
    targetBooking = r.booking;
  });

  test('anonymous (401), customers and providers (403) are refused', async () => {
    for (const [method, path, body] of [
      ['GET', '/admin/reviews'],
      ['PATCH', `/admin/reviews/${target._id}/status`, { status: 'hidden', note: 'not allowed' }],
      ['DELETE', `/admin/reviews/${target._id}`],
    ]) {
      status(await h.request(method, path, { body }), 401);
      status(await h.request(method, path, { token: c3.token, body }), 403);
      status(await h.request(method, path, { token: pB.token, body }), 403);
    }
  });

  test('lists every review, including hidden ones, with filters and pagination', async () => {
    const all = await get('/admin/reviews?limit=5', admin);
    status(all, 200);
    assert.equal(all.body.data.reviews.length, 5);
    assert.ok(all.body.pagination.total > 20);
    assert.ok(all.body.data.reviews[0].customer.email, 'admins see the customer\'s details');

    const byProvider = await get(`/admin/reviews?provider=${pB.profileId}&limit=50`, admin);
    assert.ok(byProvider.body.data.reviews.length >= 1);
    assert.ok(byProvider.body.data.reviews.every((r) => r.provider._id === pB.profileId));
    const byService = await get(`/admin/reviews?service=${svcB._id}&limit=50`, admin);
    assert.ok(byService.body.data.reviews.every((r) => r.service === svcB._id));
    const byCustomer = await get(`/admin/reviews?customer=${c3.user._id}&limit=50`, admin);
    assert.ok(byCustomer.body.data.reviews.every((r) => r.customer._id === String(c3.user._id)));
    const byRating = await get('/admin/reviews?rating=2&limit=50', admin);
    assert.ok(byRating.body.data.reviews.every((r) => r.rating === 2));
    const byText = await get('/admin/reviews?q=never%20be%20rewritten', admin);
    assert.deepEqual(byText.body.data.reviews.map((r) => r._id), [target._id]);
    assert.deepEqual((await get('/admin/reviews?q=.*(', admin)).body.data.reviews, []);
    const sorted = await get('/admin/reviews?sort=highest&limit=50', admin);
    const stars = sorted.body.data.reviews.map((r) => r.rating);
    assert.deepEqual(stars, [...stars].sort((a, b) => b - a));
  });

  test('rejects invalid filters (400)', async () => {
    for (const qs of ['status=maybe', 'provider=abc', 'service=abc', 'customer=abc', 'rating=9', 'page=0', 'limit=99', 'sort=x', 'q[$ne]=a', 'status=hidden&status=published']) {
      status(await get(`/admin/reviews?${qs}`, admin), 400, qs);
    }
  });

  test('hiding needs a note and records who hid it; the content is never changed', async () => {
    const url = `/admin/reviews/${target._id}/status`;
    status(await send('PATCH', url, admin, { status: 'hidden' }), 400);
    status(await send('PATCH', url, admin, { status: 'hidden', note: 'ab' }), 400);
    status(await send('PATCH', url, admin, { status: 'deleted', note: 'abcd' }), 400);
    status(await send('PATCH', url, admin, { status: ['hidden'], note: 'abcd' }), 400);
    status(await send('PATCH', url, admin, {}), 400);
    for (const extra of [{ rating: 5 }, { comment: 'Edited by admin' }, { customer: String(c1.user._id) }, { averageRating: 5 }]) {
      status(await send('PATCH', url, admin, { status: 'hidden', note: 'Policy violation', ...extra }), 403, JSON.stringify(extra));
    }
    assert.equal((await Review.findById(target._id).lean()).status, 'published');

    const res = await send('PATCH', url, admin, { status: 'hidden', note: 'Policy violation' });
    status(res, 200);
    const r = res.body.data.review;
    assert.equal(r.status, 'hidden');
    assert.equal(r.moderationNote, 'Policy violation');
    assert.equal(r.moderatedBy._id, String(admin.user._id));
    assert.ok(r.moderatedAt);
    assert.equal(r.rating, 2); // untouched
    assert.equal(r.comment, 'Original wording that must never be rewritten'); // untouched
    status(await send('PATCH', url, admin, { status: 'hidden', note: 'Again' }), 409);
  });

  test('a hidden review disappears from public pages and can be found with the status filter', async () => {
    const pub = await get(`/providers/${pB.profileId}/reviews?limit=50`);
    assert.ok(!pub.body.data.reviews.some((r) => r._id === target._id));
    const hidden = await get('/admin/reviews?status=hidden&limit=50', admin);
    assert.ok(hidden.body.data.reviews.some((r) => r._id === target._id));
    assert.ok(hidden.body.data.reviews.every((r) => r.status === 'hidden'));
  });

  test('a published review cannot be deleted by an admin (409): hide it first', async () => {
    const r = (await reviewed(c1, pB, svcB, 3, 'A perfectly acceptable review')).review;
    status(await send('DELETE', `/admin/reviews/${r._id}`, admin), 409);
    assert.equal(await Review.countDocuments({ _id: r._id }), 1);
  });

  test('restoring makes the review public again; hidden reviews can then be deleted', async () => {
    const url = `/admin/reviews/${target._id}/status`;
    const restored = await send('PATCH', url, admin, { status: 'published' });
    status(restored, 200);
    assert.equal(restored.body.data.review.status, 'published');
    assert.ok((await get(`/providers/${pB.profileId}/reviews?limit=50`)).body.data.reviews.some((r) => r._id === target._id));
    status(await send('PATCH', url, admin, { status: 'published' }), 409);

    await send('PATCH', url, admin, { status: 'hidden', note: 'Final decision: remove' });
    status(await send('DELETE', `/admin/reviews/${target._id}`, admin), 200);
    status(await send('DELETE', `/admin/reviews/${target._id}`, admin), 404);
    status(await send('PATCH', url, admin, { status: 'published' }), 404);
    status(await send('DELETE', '/admin/reviews/abc', admin), 400);
    status(await send('PATCH', '/admin/reviews/abc/status', admin, { status: 'hidden', note: 'abcd' }), 400);
    assert.equal(await Review.countDocuments({ _id: target._id }), 0);
  });

  test('after the review is deleted, the booking record is untouched and can be reviewed again', async () => {
    const b = await get(`/bookings/${targetBooking._id}`, c3);
    status(b, 200);
    assert.equal(b.body.data.booking.status, 'completed');
    status(await review(c3, targetBooking._id, 4, 'Writing a fresh review now'), 201);
  });
});
