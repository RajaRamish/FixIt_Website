// Module 5: Booking Management
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const s = require('./scenario');

const { MISSING_ID } = s;
let admin;
let c1; // customer 1
let c2; // customer 2
let pA; // verified provider A
let pB; // verified provider B
let pPending; // provider awaiting verification
let plumbing;
let carpentry;
let svcA; // active service of A
let svcA2; // second active service of A
let svcB; // active service of B
let svcPending; // service of the pending provider

const get = (path, who) => h.request('GET', path, { token: who && who.token });
const patch = (path, who, body) => h.request('PATCH', path, { token: who && who.token, body });
const status = (res, expected, label = '') => assert.equal(res.status, expected, `${label} ${JSON.stringify(res.body)}`);

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
  c1 = await h.createUser('customer', { name: 'Customer One', phone: '03111111111' });
  c2 = await h.createUser('customer', { name: 'Customer Two', phone: '03222222222' });
  plumbing = await h.createCategory('Plumbing');
  carpentry = await h.createCategory('Carpentry');
  pA = await s.verifiedProvider(admin, 'Alpha Fixers', [plumbing, carpentry]);
  pB = await s.verifiedProvider(admin, 'Beta Works', [plumbing]);
  pPending = await s.verifiedProvider(admin, 'Gamma Pending', [plumbing], { verify: false });
  svcA = await s.createService(pA, plumbing, { title: 'Pipe Leak Repair', basePrice: 1500 });
  svcA2 = await s.createService(pA, carpentry, { title: 'Door Fixing', basePrice: 900 });
  svcB = await s.createService(pB, plumbing, { title: 'Bathroom Fitting', basePrice: 4000 });
  svcPending = await s.createService(pPending, plumbing, { title: 'Pending Provider Service' });
});
after(h.stop);

describe('creating a booking', () => {
  test('requires a customer account (401 anonymous, 403 provider/admin)', async () => {
    const body = s.bookingBody(svcA._id);
    status(await h.request('POST', '/bookings', { body }), 401);
    status(await h.request('POST', '/bookings', { token: pA.token, body }), 403);
    status(await h.request('POST', '/bookings', { token: admin.token, body }), 403);
  });

  test('creates a pending booking with a price and service snapshot (201)', async () => {
    const res = await s.placeBooking(c1, svcA._id, { notes: 'Please call before arriving' });
    status(res, 201);
    const b = res.body.data.booking;
    assert.equal(b.status, 'pending');
    assert.equal(b.customer, String(c1.user._id));
    assert.equal(b.service, svcA._id);
    assert.equal(b.agreedPrice, 1500);
    assert.equal(b.serviceSnapshot.title, 'Pipe Leak Repair');
    assert.equal(b.serviceSnapshot.categoryName, 'Plumbing');
    assert.equal(b.serviceSnapshot.providerBusinessName, 'Alpha Fixers');
    assert.equal(b.contactName, 'Customer One'); // defaults from the account
    assert.equal(b.contactPhone, '03111111111');
    assert.equal(b.customerNotes, 'Please call before arriving');
    assert.equal(b.statusHistory.length, 1);
    assert.equal(b.statusHistory[0].to, 'pending');
    assert.equal(b.provider.businessName, 'Alpha Fixers');
    assert.equal(b.provider.phone, undefined, 'provider phone stays hidden until accepted');
    for (const hidden of ['providerUser', 'duplicateKey', 'idempotencyKey', 'requestFingerprint', '__v']) {
      assert.equal(b[hidden], undefined, `${hidden} must not be exposed`);
    }
  });

  test('accepts a custom contact name and phone', async () => {
    const res = await s.placeBooking(c1, svcA._id, { contactName: 'Mr Ahmed', contactPhone: '0300-9999999' });
    status(res, 201);
    assert.equal(res.body.data.booking.contactName, 'Mr Ahmed');
    assert.equal(res.body.data.booking.contactPhone, '0300-9999999');
  });

  test('a later price or title change does not alter an existing booking', async () => {
    const svc = await s.createService(pA, plumbing, { title: 'Snapshot Test Service', basePrice: 1000 });
    const booking = await s.mustPlace(c1, svc._id);
    status(await h.request('PUT', `/providers/services/${svc._id}`, {
      token: pA.token, body: { title: 'Renamed Service', basePrice: 9999 },
    }), 200);
    const res = await get(`/bookings/${booking._id}`, c1);
    status(res, 200);
    assert.equal(res.body.data.booking.agreedPrice, 1000);
    assert.equal(res.body.data.booking.serviceSnapshot.title, 'Snapshot Test Service');
  });

  test('rejects missing and malformed fields (400)', async () => {
    const ok = s.bookingBody(svcA._id);
    const bad = [
      {},
      { ...ok, serviceId: undefined },
      { ...ok, serviceId: 'abc' },
      { ...ok, serviceId: { $ne: null } },
      { ...ok, bookingDate: undefined },
      { ...ok, bookingDate: '12/05/2030' },
      { ...ok, bookingDate: '2030-02-31' },
      { ...ok, bookingDate: 20300101 },
      { ...ok, preferredTime: '24:00' },
      { ...ok, preferredTime: '9:5' },
      { ...ok, preferredTime: undefined },
      { ...ok, address: 'abc' },
      { ...ok, address: '<script>alert(1)</script>' },
      { ...ok, city: undefined },
      { ...ok, contactPhone: 'abc' },
      { ...ok, contactName: '<b>x</b>' },
      { ...ok, notes: '<img src=x>' },
      { ...ok, notes: 'x'.repeat(501) },
    ];
    for (const body of bad) {
      status(await h.request('POST', '/bookings', { token: c1.token, body }), 400, JSON.stringify(body).slice(0, 80));
    }
  });

  test('rejects past dates and dates too far ahead (400)', async () => {
    const yesterday = await s.placeBooking(c1, svcA._id, { bookingDate: s.futureDate(-1), preferredTime: '10:00' });
    status(yesterday, 400);
    assert.equal(yesterday.body.errors[0].field, 'bookingDate');
    status(await s.placeBooking(c1, svcA._id, { bookingDate: s.futureDate(-30), preferredTime: '10:00' }), 400);
    // Too soon: less than the minimum lead time from now (business time zone).
    const soon = new Date(Date.now() + 5 * 3600 * 1000 + 5 * 60 * 1000); // 5 min from now, in PKT wall-clock
    const hh = String(soon.getUTCHours()).padStart(2, '0');
    const mm = String(soon.getUTCMinutes()).padStart(2, '0');
    status(await s.placeBooking(c1, svcA._id, { bookingDate: soon.toISOString().slice(0, 10), preferredTime: `${hh}:${mm}` }), 400);
    status(await s.placeBooking(c1, svcA._id, { bookingDate: s.futureDate(400), preferredTime: '10:00' }), 400);
  });

  test('rejects unknown, inactive and ineligible services (404)', async () => {
    status(await s.placeBooking(c1, MISSING_ID), 404);
    // Inactive service
    const inactive = await s.createService(pA, plumbing, { title: 'Hidden Service', isActive: false });
    status(await s.placeBooking(c1, inactive._id), 404);
    // Provider not verified
    status(await s.placeBooking(c1, svcPending._id), 404);
  });

  test('rejects a service whose category was deactivated (404)', async () => {
    const cat = await h.createCategory('Temporary Category');
    const prov = await s.verifiedProvider(admin, 'Temp Co', [cat]);
    const svc = await s.createService(prov, cat);
    status(await s.placeBooking(c1, svc._id), 201);
    await h.request('PATCH', `/admin/categories/${cat._id}/status`, { token: admin.token, body: { isActive: false } });
    status(await s.placeBooking(c1, svc._id), 404);
  });

  test('rejects an unavailable provider (409) and a deactivated provider account (404)', async () => {
    const prov = await s.verifiedProvider(admin, 'Sleepy Co', [plumbing]);
    const svc = await s.createService(prov, plumbing);
    status(await h.request('PATCH', '/providers/me/availability', { token: prov.token, body: { isAvailable: false } }), 200);
    status(await s.placeBooking(c1, svc._id), 409);
    status(await h.request('PATCH', '/providers/me/availability', { token: prov.token, body: { isAvailable: true } }), 200);
    status(await s.placeBooking(c1, svc._id), 201);
    status(await h.request('PATCH', `/admin/providers/${prov.profileId}/status`, { token: admin.token, body: { isActive: false } }), 200);
    status(await s.placeBooking(c1, svc._id), 404);
  });

  test('protected fields cannot be sent (403)', async () => {
    for (const extra of [
      { status: 'accepted' }, { agreedPrice: 1 }, { customer: String(c2.user._id) },
      { provider: pA.profileId }, { providerUser: String(pA.user._id) }, { serviceSnapshot: { title: 'x' } },
      { statusHistory: [] }, { scheduledAt: '2030-01-01T00:00:00Z' }, { idempotencyKey: 'abc' },
    ]) {
      status(await s.placeBooking(c1, svcA._id, extra), 403, JSON.stringify(extra));
    }
  });

  test('NoSQL operators in the body never reach the database', async () => {
    const res = await s.placeBooking(c1, svcA._id, { city: { $gt: '' } });
    status(res, 400);
  });
});

describe('duplicate and repeated requests', () => {
  test('the same customer cannot hold two open bookings for the same service and time (409)', async () => {
    const slot = s.nextSlot();
    status(await s.placeBooking(c1, svcA._id, slot), 201);
    status(await s.placeBooking(c1, svcA._id, slot), 409);
    status(await s.placeBooking(c2, svcA._id, slot), 201); // a different customer is fine
    status(await s.placeBooking(c1, svcB._id, slot), 201); // a different service is fine
  });

  test('simultaneous identical requests create exactly one booking', async () => {
    const slot = s.nextSlot();
    const results = await Promise.all(Array.from({ length: 6 }, () => s.placeBooking(c1, svcA2._id, slot)));
    const codes = results.map((r) => r.status).sort();
    assert.deepEqual(codes, [201, 409, 409, 409, 409, 409]);
    const list = await get(`/admin/bookings?customer=${c1.user._id}&service=${svcA2._id}&dateFrom=${slot.bookingDate}&dateTo=${slot.bookingDate}`, admin);
    assert.equal(list.body.pagination.total, 1);
  });

  test('a cancelled booking frees its time slot', async () => {
    const slot = s.nextSlot();
    const first = await s.placeBooking(c1, svcA._id, slot);
    status(await patch(`/bookings/${first.body.data.booking._id}/cancel`, c1, { reason: 'Changed my mind' }), 200);
    status(await s.placeBooking(c1, svcA._id, slot), 201);
  });

  test('Idempotency-Key: a retry returns the same booking instead of a duplicate', async () => {
    const body = s.bookingBody(svcA._id);
    const headers = { 'Idempotency-Key': 'retry-key-0001' };
    const first = await h.request('POST', '/bookings', { token: c1.token, body, headers });
    const second = await h.request('POST', '/bookings', { token: c1.token, body, headers });
    status(first, 201);
    status(second, 200);
    assert.equal(second.body.data.booking._id, first.body.data.booking._id);
    // Even after the original was cancelled, the key still points at that booking.
    await patch(`/bookings/${first.body.data.booking._id}/cancel`, c1, {});
    const third = await h.request('POST', '/bookings', { token: c1.token, body, headers });
    assert.equal(third.body.data.booking._id, first.body.data.booking._id);
  });

  test('Idempotency-Key reused for a different request is refused (409); keys are per customer', async () => {
    const headers = { 'Idempotency-Key': 'shared-key-0002' };
    status(await h.request('POST', '/bookings', { token: c1.token, body: s.bookingBody(svcA._id), headers }), 201);
    status(await h.request('POST', '/bookings', { token: c1.token, body: s.bookingBody(svcA._id), headers }), 409);
    status(await h.request('POST', '/bookings', { token: c2.token, body: s.bookingBody(svcA._id), headers }), 201);
  });

  test('simultaneous requests with the same Idempotency-Key produce one booking', async () => {
    const body = s.bookingBody(svcB._id);
    const headers = { 'Idempotency-Key': 'parallel-key-0003' };
    const results = await Promise.all(Array.from({ length: 6 }, () => h.request('POST', '/bookings', { token: c1.token, body, headers })));
    assert.ok(results.every((r) => [200, 201].includes(r.status)), JSON.stringify(results.map((r) => r.status)));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(new Set(results.map((r) => r.body.data.booking._id)).size, 1);
  });

  test('a malformed Idempotency-Key is rejected (400)', async () => {
    const res = await h.request('POST', '/bookings', {
      token: c1.token, body: s.bookingBody(svcA._id), headers: { 'Idempotency-Key': 'bad key!' },
    });
    status(res, 400);
  });
});

describe('customer: viewing bookings', () => {
  let mine; // c1's booking
  let others; // c2's booking

  before(async () => {
    mine = await s.mustPlace(c1, svcB._id);
    others = await s.mustPlace(c2, svcB._id);
  });

  test('anonymous (401), provider and admin (403) cannot use customer endpoints', async () => {
    for (const path of ['/bookings/my', `/bookings/${mine._id}`]) {
      status(await get(path), 401);
      status(await get(path, pA), 403);
      status(await get(path, admin), 403);
    }
  });

  test('lists only the customer\'s own bookings', async () => {
    const res = await get('/bookings/my?limit=50', c1);
    status(res, 200);
    assert.ok(res.body.data.bookings.length > 0);
    assert.ok(res.body.data.bookings.every((b) => b.customer === String(c1.user._id)));
    assert.ok(!res.body.data.bookings.some((b) => b._id === others._id));
    const mineOnly = await get('/bookings/my?limit=50', c2);
    assert.ok(mineOnly.body.data.bookings.every((b) => b.customer === String(c2.user._id)));
  });

  test('shows booking details and status to the owner (200)', async () => {
    const res = await get(`/bookings/${mine._id}`, c1);
    status(res, 200);
    assert.equal(res.body.data.booking._id, mine._id);
    assert.equal(res.body.data.booking.status, 'pending');
  });

  test('another customer cannot read the booking: 404, not 403 (IDOR)', async () => {
    status(await get(`/bookings/${mine._id}`, c2), 404);
    status(await patch(`/bookings/${mine._id}/cancel`, c2, {}), 404);
    // ...and it is still untouched
    assert.equal((await get(`/bookings/${mine._id}`, c1)).body.data.booking.status, 'pending');
  });

  test('validates ids and finds nothing for unknown ids', async () => {
    status(await get('/bookings/abc', c1), 400);
    status(await get(`/bookings/${MISSING_ID}`, c1), 404);
    status(await get('/bookings/%7B%22%24ne%22%3Anull%7D', c1), 400);
  });

  test('paginates and filters by status and date', async () => {
    const page1 = await get('/bookings/my?limit=2&page=1', c1);
    const page2 = await get('/bookings/my?limit=2&page=2', c1);
    status(page1, 200);
    assert.equal(page1.body.data.bookings.length, 2);
    assert.equal(page1.body.pagination.limit, 2);
    assert.ok(page1.body.pagination.pages >= 2);
    const ids1 = page1.body.data.bookings.map((b) => b._id);
    assert.ok(page2.body.data.bookings.every((b) => !ids1.includes(b._id)), 'pages must not overlap');

    const cancelled = await get('/bookings/my?status=cancelled&limit=50', c1);
    assert.ok(cancelled.body.data.bookings.every((b) => b.status === 'cancelled'));
    const onDay = await get(`/bookings/my?dateFrom=${mine.bookingDate}&dateTo=${mine.bookingDate}&limit=50`, c1);
    assert.ok(onDay.body.data.bookings.every((b) => b.bookingDate === mine.bookingDate));
    assert.ok(onDay.body.data.bookings.some((b) => b._id === mine._id));
    const sorted = await get('/bookings/my?sort=bookingDate&limit=50', c1);
    const dates = sorted.body.data.bookings.map((b) => b.bookingDate);
    assert.deepEqual(dates, [...dates].sort());
  });

  test('rejects invalid query parameters (400)', async () => {
    for (const qs of ['page=0', 'limit=500', 'status=confirmed', 'sort=password', 'dateFrom=2030-13-01', `dateFrom=2031-01-01&dateTo=2030-01-01`]) {
      status(await get(`/bookings/my?${qs}`, c1), 400, qs);
    }
  });
});

describe('provider: viewing and processing bookings', () => {
  let b1;
  let b2;
  let forB;

  before(async () => {
    b1 = await s.mustPlace(c1, svcA._id);
    b2 = await s.mustPlace(c2, svcA._id);
    forB = await s.mustPlace(c1, svcB._id);
  });

  test('anonymous (401), customer and admin (403) cannot use provider endpoints', async () => {
    for (const [method, path, body] of [
      ['GET', '/providers/bookings'],
      ['GET', `/providers/bookings/${b1._id}`],
      ['PATCH', `/providers/bookings/${b1._id}/status`, { status: 'accepted' }],
    ]) {
      status(await h.request(method, path, { body }), 401);
      status(await h.request(method, path, { token: c1.token, body }), 403);
      status(await h.request(method, path, { token: admin.token, body }), 403);
    }
  });

  test('a provider sees only the bookings assigned to them', async () => {
    const a = await get('/providers/bookings?limit=50', pA);
    const b = await get('/providers/bookings?limit=50', pB);
    status(a, 200);
    assert.ok(a.body.data.bookings.some((x) => x._id === b1._id));
    assert.ok(!a.body.data.bookings.some((x) => x._id === forB._id));
    assert.ok(b.body.data.bookings.some((x) => x._id === forB._id));
    assert.ok(!b.body.data.bookings.some((x) => x._id === b1._id));
    assert.equal(a.body.data.bookings[0].providerUser, undefined);
    assert.ok(a.body.data.bookings[0].customer.name);
    assert.equal(a.body.data.bookings[0].customer.email, undefined, 'customer email is not exposed to providers');
  });

  test('provider details: own booking 200, another provider\'s booking 404', async () => {
    status(await get(`/providers/bookings/${b1._id}`, pA), 200);
    status(await get(`/providers/bookings/${b1._id}`, pB), 404);
    status(await get('/providers/bookings/abc', pA), 400);
    status(await get(`/providers/bookings/${MISSING_ID}`, pA), 404);
  });

  test('a provider cannot change someone else\'s booking (404) and the booking stays unchanged', async () => {
    status(await s.providerSetStatus(pB, b1._id, 'accepted'), 404);
    assert.equal((await get(`/bookings/${b1._id}`, c1)).body.data.booking.status, 'pending');
  });

  test('accepting a booking reveals the provider phone to the customer', async () => {
    const res = await s.providerSetStatus(pA, b1._id, 'accepted');
    status(res, 200);
    assert.equal(res.body.data.booking.status, 'accepted');
    const customerView = await get(`/bookings/${b1._id}`, c1);
    assert.ok(customerView.body.data.booking.provider.phone, 'phone visible after acceptance');
    const history = customerView.body.data.booking.statusHistory;
    assert.deepEqual(history.map((e) => e.to), ['pending', 'accepted']);
    assert.equal(history[1].byRole, 'provider');
  });

  test('rejecting needs a reason; the customer can see it', async () => {
    status(await s.providerSetStatus(pA, b2._id, 'rejected'), 400);
    status(await s.providerSetStatus(pA, b2._id, 'rejected', 'ab'), 400);
    const res = await s.providerSetStatus(pA, b2._id, 'rejected', 'Fully booked that day');
    status(res, 200);
    const view = await get(`/bookings/${b2._id}`, c2);
    assert.equal(view.body.data.booking.status, 'rejected');
    assert.equal(view.body.data.booking.rejectionReason, 'Fully booked that day');
    assert.equal(view.body.data.booking.provider.phone, undefined);
  });

  test('completion workflow: accepted → in_progress → completed', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    status(await s.providerSetStatus(pA, b._id, 'accepted'), 200);
    status(await s.providerSetStatus(pA, b._id, 'in_progress'), 200);
    const done = await s.providerSetStatus(pA, b._id, 'completed');
    status(done, 200);
    const history = done.body.data.booking.statusHistory.map((e) => e.to);
    assert.deepEqual(history, ['pending', 'accepted', 'in_progress', 'completed']);
  });

  test('invalid transitions are refused (409) and the status stays unchanged', async () => {
    const pending = await s.mustPlace(c1, svcA._id);
    for (const to of ['in_progress', 'completed', 'cancelled']) {
      status(await s.providerSetStatus(pA, pending._id, to, 'some reason'), 409, `pending→${to}`);
    }
    await s.advance(pA, pending._id, ['accepted']);
    status(await s.providerSetStatus(pA, pending._id, 'accepted'), 409, 'accepted→accepted');
    status(await s.providerSetStatus(pA, pending._id, 'completed'), 409, 'accepted→completed (skipping a step)');
    status(await s.providerSetStatus(pA, pending._id, 'rejected', 'too late'), 409, 'accepted→rejected');
    await s.advance(pA, pending._id, ['in_progress']);
    status(await s.providerSetStatus(pA, pending._id, 'cancelled', 'work already started'), 409, 'in_progress→cancelled');
    status(await s.providerSetStatus(pA, pending._id, 'accepted'), 409, 'in_progress→accepted (going back)');
    await s.advance(pA, pending._id, ['completed']);
    for (const to of ['accepted', 'rejected', 'in_progress', 'completed', 'cancelled']) {
      status(await s.providerSetStatus(pA, pending._id, to, 'some reason'), 409, `completed→${to}`);
    }
    assert.equal((await get(`/bookings/${pending._id}`, c1)).body.data.booking.status, 'completed');
  });

  test('unknown statuses and missing fields are rejected (400)', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    for (const body of [{}, { status: 'confirmed' }, { status: 'pending' }, { status: 'ACCEPTED' }, { status: { $ne: 'x' } }, { status: ['accepted'] }]) {
      status(await h.request('PATCH', `/providers/bookings/${b._id}/status`, { token: pA.token, body }), 400, JSON.stringify(body));
    }
    status(await h.request('PATCH', '/providers/bookings/abc/status', { token: pA.token, body: { status: 'accepted' } }), 400);
    status(await s.providerSetStatus(pA, MISSING_ID, 'accepted'), 404);
  });

  test('a provider may cancel only an accepted booking, with a reason', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    status(await s.providerSetStatus(pA, b._id, 'cancelled', 'Cannot make it'), 409, 'pending → cancelled (must reject)');
    await s.advance(pA, b._id, ['accepted']);
    status(await s.providerSetStatus(pA, b._id, 'cancelled'), 400, 'reason required');
    const res = await s.providerSetStatus(pA, b._id, 'cancelled', 'Vehicle breakdown');
    status(res, 200);
    assert.equal(res.body.data.booking.cancellationReason, 'Vehicle breakdown');
    assert.equal(res.body.data.booking.cancelledByRole, 'provider');
  });

  test('providers cannot change protected fields through the status endpoint (403)', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    for (const extra of [{ agreedPrice: 1 }, { bookingDate: '2031-01-01' }, { customer: String(c2.user._id) }, { provider: pB.profileId }, { cancellationReason: 'x' }]) {
      const res = await h.request('PATCH', `/providers/bookings/${b._id}/status`, { token: pA.token, body: { status: 'accepted', ...extra } });
      status(res, 403, JSON.stringify(extra));
    }
    assert.equal((await get(`/bookings/${b._id}`, c1)).body.data.booking.status, 'pending');
  });

  test('two simultaneous decisions: exactly one wins, the other gets 409', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    const results = await Promise.all([
      s.providerSetStatus(pA, b._id, 'accepted'),
      s.providerSetStatus(pA, b._id, 'rejected', 'Not available'),
      s.providerSetStatus(pA, b._id, 'accepted'),
      s.providerSetStatus(pA, b._id, 'rejected', 'Not available'),
    ]);
    const codes = results.map((r) => r.status).sort();
    assert.deepEqual(codes, [200, 409, 409, 409]);
    const final = (await get(`/bookings/${b._id}`, c1)).body.data.booking;
    assert.equal(final.statusHistory.length, 2, 'only one transition recorded');
    assert.equal(final.status, final.statusHistory[1].to);
  });

  test('filters by status and paginates', async () => {
    const accepted = await get('/providers/bookings?status=accepted&limit=50', pA);
    assert.ok(accepted.body.data.bookings.length > 0);
    assert.ok(accepted.body.data.bookings.every((b) => b.status === 'accepted'));
    const page = await get('/providers/bookings?limit=3&page=1', pA);
    assert.equal(page.body.data.bookings.length, 3);
    assert.ok(page.body.pagination.total > 3);
  });
});

describe('customer: cancelling', () => {
  test('cancels a pending booking, with or without a reason (200)', async () => {
    const a = await s.mustPlace(c1, svcA._id);
    const res = await patch(`/bookings/${a._id}/cancel`, c1, { reason: 'No longer needed' });
    status(res, 200);
    assert.equal(res.body.data.booking.status, 'cancelled');
    assert.equal(res.body.data.booking.cancellationReason, 'No longer needed');
    assert.equal(res.body.data.booking.cancelledByRole, 'customer');
    const b = await s.mustPlace(c1, svcA._id);
    status(await patch(`/bookings/${b._id}/cancel`, c1, {}), 200);
  });

  test('cancels an accepted booking (200)', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    await s.advance(pA, b._id, ['accepted']);
    status(await patch(`/bookings/${b._id}/cancel`, c1, { reason: 'Plans changed' }), 200);
  });

  test('cannot cancel in-progress, completed, rejected or already cancelled bookings (409)', async () => {
    const inProgress = await s.mustPlace(c1, svcA._id);
    await s.advance(pA, inProgress._id, ['accepted', 'in_progress']);
    status(await patch(`/bookings/${inProgress._id}/cancel`, c1, {}), 409);

    await s.advance(pA, inProgress._id, ['completed']);
    status(await patch(`/bookings/${inProgress._id}/cancel`, c1, {}), 409);

    const rejected = await s.mustPlace(c1, svcA._id);
    await s.providerSetStatus(pA, rejected._id, 'rejected', 'Sorry');
    status(await patch(`/bookings/${rejected._id}/cancel`, c1, {}), 409);

    const cancelled = await s.mustPlace(c1, svcA._id);
    status(await patch(`/bookings/${cancelled._id}/cancel`, c1, {}), 200);
    status(await patch(`/bookings/${cancelled._id}/cancel`, c1, {}), 409);
  });

  test('the cancel endpoint cannot be used to change other fields (403) or with a bad reason (400)', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    status(await patch(`/bookings/${b._id}/cancel`, c1, { status: 'completed' }), 403);
    status(await patch(`/bookings/${b._id}/cancel`, c1, { agreedPrice: 1 }), 403);
    status(await patch(`/bookings/${b._id}/cancel`, c1, { reason: '<script>' }), 400);
    status(await patch(`/bookings/${b._id}/cancel`, c1, { reason: 'x'.repeat(501) }), 400);
    status(await patch('/bookings/abc/cancel', c1, {}), 400);
    status(await patch(`/bookings/${MISSING_ID}/cancel`, c1, {}), 404);
    status(await patch(`/bookings/${b._id}/cancel`, pA, {}), 403);
    status(await patch(`/bookings/${b._id}/cancel`, null, {}), 401);
  });

  test('a cancel racing an accept never leaves the booking in an inconsistent state', async () => {
    const b = await s.mustPlace(c1, svcA._id);
    const [cancel, accept] = await Promise.all([patch(`/bookings/${b._id}/cancel`, c1, {}), s.providerSetStatus(pA, b._id, 'accepted')]);
    assert.equal(cancel.status, 200); // cancelling is allowed from pending AND accepted
    assert.ok([200, 409].includes(accept.status));
    const final = (await get(`/bookings/${b._id}`, c1)).body.data.booking;
    assert.equal(final.status, 'cancelled');
    const path = final.statusHistory.map((e) => e.to);
    assert.ok(['pending,cancelled', 'pending,accepted,cancelled'].includes(path.join(',')), path.join(','));
  });
});

describe('admin: bookings', () => {
  let target;
  let inProgress;

  before(async () => {
    target = await s.mustPlace(c1, svcB._id, { notes: 'unique-search-note' });
    inProgress = await s.mustPlace(c2, svcB._id);
    await s.advance(pB, inProgress._id, ['accepted', 'in_progress']);
  });

  test('anonymous (401), customers and providers (403) are refused', async () => {
    for (const [method, path, body] of [
      ['GET', '/admin/bookings'],
      ['GET', `/admin/bookings/${target._id}`],
      ['PATCH', `/admin/bookings/${target._id}/status`, { status: 'cancelled', note: 'no' }],
    ]) {
      status(await h.request(method, path, { body }), 401);
      status(await h.request(method, path, { token: c1.token, body }), 403);
      status(await h.request(method, path, { token: pA.token, body }), 403);
    }
  });

  test('lists all bookings with pagination', async () => {
    const res = await get('/admin/bookings?limit=5', admin);
    status(res, 200);
    assert.equal(res.body.data.bookings.length, 5);
    assert.ok(res.body.pagination.total > 20);
    assert.ok(res.body.data.bookings[0].customer.email, 'admins see customer details');
    const p2 = await get('/admin/bookings?limit=5&page=2', admin);
    const ids = res.body.data.bookings.map((b) => b._id);
    assert.ok(p2.body.data.bookings.every((b) => !ids.includes(b._id)));
  });

  test('filters by status, customer, provider, service and date', async () => {
    const byStatus = await get('/admin/bookings?status=in_progress&limit=50', admin);
    assert.ok(byStatus.body.data.bookings.length >= 1);
    assert.ok(byStatus.body.data.bookings.every((b) => b.status === 'in_progress'));

    const byCustomer = await get(`/admin/bookings?customer=${c2.user._id}&limit=50`, admin);
    assert.ok(byCustomer.body.data.bookings.every((b) => b.customer._id === String(c2.user._id)));

    const byProvider = await get(`/admin/bookings?provider=${pB.profileId}&limit=50`, admin);
    assert.ok(byProvider.body.data.bookings.length >= 2);
    assert.ok(byProvider.body.data.bookings.every((b) => b.provider._id === pB.profileId));

    const byService = await get(`/admin/bookings?service=${svcA2._id}&limit=50`, admin);
    assert.ok(byService.body.data.bookings.every((b) => b.service === svcA2._id));

    const byDate = await get(`/admin/bookings?dateFrom=${target.bookingDate}&dateTo=${target.bookingDate}&limit=50`, admin);
    assert.ok(byDate.body.data.bookings.some((b) => b._id === target._id));
    assert.ok(byDate.body.data.bookings.every((b) => b.bookingDate === target.bookingDate));

    const combined = await get(`/admin/bookings?status=pending&provider=${pB.profileId}&customer=${c1.user._id}&limit=50`, admin);
    assert.ok(combined.body.data.bookings.some((b) => b._id === target._id));
  });

  test('searches customers, providers, services, phones and ids', async () => {
    const find = async (q) => (await get(`/admin/bookings?q=${encodeURIComponent(q)}&limit=50`, admin)).body.data.bookings;
    assert.ok((await find('Customer Two')).every((b) => b.customer.name === 'Customer Two'));
    assert.ok((await find('Beta Works')).every((b) => b.provider.businessName === 'Beta Works'));
    assert.ok((await find('Bathroom Fitting')).length > 0);
    assert.ok((await find('03222222222')).length > 0);
    assert.deepEqual((await find(target._id)).map((b) => b._id), [target._id]);
    assert.deepEqual(await find('zzzz-nothing-here'), []);
    assert.deepEqual(await find('.*('), []); // regex characters are escaped
  });

  test('rejects invalid filters (400)', async () => {
    for (const qs of ['customer=abc', 'provider=abc', 'service=abc', 'status=maybe', 'page=0', 'limit=99', 'q[$ne]=x']) {
      status(await get(`/admin/bookings?${qs}`, admin), 400, qs);
    }
  });

  test('shows full details including the status history', async () => {
    const res = await get(`/admin/bookings/${inProgress._id}`, admin);
    status(res, 200);
    const b = res.body.data.booking;
    assert.equal(b.customer.email.length > 0, true);
    assert.equal(b.statusHistory.length, 3);
    assert.equal(b.statusHistory[1].by.role, 'provider');
    status(await get('/admin/bookings/abc', admin), 400);
    status(await get(`/admin/bookings/${MISSING_ID}`, admin), 404);
  });

  test('admin actions need a note and only allow cancel / force-complete', async () => {
    const url = `/admin/bookings/${target._id}/status`;
    status(await patch(url, admin, { status: 'cancelled' }), 400);
    status(await patch(url, admin, { status: 'cancelled', note: 'ab' }), 400);
    for (const bad of ['accepted', 'rejected', 'in_progress', 'pending', 'confirmed']) {
      status(await patch(url, admin, { status: bad, note: 'not allowed' }), 400, bad);
    }
    status(await patch(url, admin, { status: 'completed', note: 'cannot complete a pending booking' }), 409);
    status(await patch(url, admin, { status: 'cancelled', note: 'x', agreedPrice: 1 }), 403);
    assert.equal((await get(`/admin/bookings/${target._id}`, admin)).body.data.booking.status, 'pending');
  });

  test('an admin cancellation is recorded as an override with the note', async () => {
    const res = await patch(`/admin/bookings/${target._id}/status`, admin, { status: 'cancelled', note: 'Reported as fraudulent' });
    status(res, 200);
    const b = res.body.data.booking;
    assert.equal(b.status, 'cancelled');
    assert.equal(b.cancelledByRole, 'admin');
    assert.equal(b.cancellationReason, 'Reported as fraudulent');
    const last = b.statusHistory[b.statusHistory.length - 1];
    assert.equal(last.isAdminOverride, true);
    assert.equal(last.byRole, 'admin');
    assert.equal(last.note, 'Reported as fraudulent');
    assert.equal(b.statusHistory[0].isAdminOverride, false);
  });

  test('admin can force-complete an in-progress booking (dispute resolution), but never re-open a finished one', async () => {
    const res = await patch(`/admin/bookings/${inProgress._id}/status`, admin, { status: 'completed', note: 'Customer confirmed by phone' });
    status(res, 200);
    assert.equal(res.body.data.booking.status, 'completed');
    for (const to of ['cancelled', 'completed']) {
      status(await patch(`/admin/bookings/${inProgress._id}/status`, admin, { status: to, note: 'try again' }), 409);
    }
    status(await patch(`/admin/bookings/${target._id}/status`, admin, { status: 'cancelled', note: 'again' }), 409);
    status(await patch(`/admin/bookings/${MISSING_ID}/status`, admin, { status: 'cancelled', note: 'nothing here' }), 404);
    status(await patch('/admin/bookings/abc/status', admin, { status: 'cancelled', note: 'bad id' }), 400);
  });
});

describe('integration with Module 4 (services)', () => {
  test('a service with open bookings cannot be deleted (409); finished bookings keep their snapshot', async () => {
    const svc = await s.createService(pA, plumbing, { title: 'Deletable Service', basePrice: 777 });
    const booking = await s.mustPlace(c1, svc._id);

    status(await h.request('DELETE', `/providers/services/${svc._id}`, { token: pA.token }), 409);
    status(await h.request('DELETE', `/admin/services/${svc._id}`, { token: admin.token }), 409);

    await s.advance(pA, booking._id, ['accepted', 'in_progress', 'completed']);
    status(await h.request('DELETE', `/providers/services/${svc._id}`, { token: pA.token }), 200);

    const res = await get(`/bookings/${booking._id}`, c1);
    status(res, 200);
    assert.equal(res.body.data.booking.agreedPrice, 777);
    assert.equal(res.body.data.booking.serviceSnapshot.title, 'Deletable Service');
  });

  test('a deactivated service stops accepting new bookings but existing ones continue', async () => {
    const svc = await s.createService(pA, plumbing);
    const booking = await s.mustPlace(c1, svc._id);
    status(await h.request('PATCH', `/providers/services/${svc._id}/status`, { token: pA.token, body: { isActive: false } }), 200);
    status(await s.placeBooking(c1, svc._id), 404);
    status(await s.providerSetStatus(pA, booking._id, 'accepted'), 200);
  });
});
