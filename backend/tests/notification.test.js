// Module 7: Notifications
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const s = require('./scenario');
const Notification = require('../src/models/Notification');
const notificationService = require('../src/services/notificationService');

const { MISSING_ID } = s;
let admin;
let c1;
let c2;
let provider;
let other;
let plumbing;
let svc;

const get = (path, who) => h.request('GET', path, { token: who && who.token });
const send = (method, path, who, body) => h.request(method, path, { token: who && who.token, body });
const status = (res, expected, label = '') => assert.equal(res.status, expected, `${label} ${JSON.stringify(res.body)}`);
const mine = async (who, query = '') => (await get(`/notifications${query}`, who)).body.data.notifications;
const ofType = async (who, type) => (await mine(who, `?type=${type}&limit=50`));
const unread = async (who) => (await get('/notifications/unread-count', who)).body.data.unreadCount;
const countFor = (who, type) => Notification.countDocuments({ recipient: who.user._id, type });

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
  c1 = await h.createUser('customer', { name: 'Customer One' });
  c2 = await h.createUser('customer', { name: 'Customer Two' });
  plumbing = await h.createCategory('Plumbing');
  provider = await s.verifiedProvider(admin, 'Alpha Fixers', [plumbing]);
  other = await s.verifiedProvider(admin, 'Beta Works', [plumbing]);
  svc = await s.createService(provider, plumbing, { title: 'Pipe Leak Repair' });
});
after(h.stop);

describe('events create notifications', () => {
  test('provider verification by an admin notifies the provider (once)', async () => {
    const list = await ofType(provider, 'verification_approved');
    assert.equal(list.length, 1);
    assert.equal(list[0].isRead, false);
    assert.equal(list[0].readAt, undefined);
    assert.equal(list[0].dedupeKey, undefined, 'internal key is never exposed');
    assert.equal(list[0].__v, undefined);
  });

  test('repeating the same verification decision does not notify again', async () => {
    const before = await countFor(provider, 'verification_approved');
    status(await send('PATCH', `/admin/providers/${provider.profileId}/verification`, admin, { verificationStatus: 'verified', note: 'again' }), 200);
    assert.equal(await countFor(provider, 'verification_approved'), before);
  });

  test('a verification rejection and a later approval each notify', async () => {
    const p = await s.verifiedProvider(admin, 'Flip Flop', [plumbing], { verify: false });
    const decide = (v) => send('PATCH', `/admin/providers/${p.profileId}/verification`, admin, { verificationStatus: v, note: 'Documents unclear' });
    status(await decide('rejected'), 200);
    status(await decide('verified'), 200);
    status(await decide('rejected'), 200);
    assert.equal(await countFor(p, 'verification_rejected'), 2);
    assert.equal(await countFor(p, 'verification_approved'), 1);
    const [latest] = await mine(p);
    assert.match(latest.message, /Documents unclear/);
  });

  test('deactivating / activating a provider notifies once per real change', async () => {
    const p = await s.verifiedProvider(admin, 'Toggle Co', [plumbing]);
    const toggle = (isActive) => send('PATCH', `/admin/providers/${p.profileId}/status`, admin, { isActive });
    status(await toggle(false), 200);
    status(await toggle(false), 200); // no change -> no new notification
    status(await toggle(true), 200);
    assert.equal(await countFor(p, 'account_deactivated'), 1);
    assert.equal(await countFor(p, 'account_activated'), 1);
  });

  test('a new booking notifies the provider, not the customer', async () => {
    const booking = await s.mustPlace(c1, svc._id);
    const list = await ofType(provider, 'booking_received');
    assert.equal(list.length, 1);
    assert.equal(list[0].booking, booking._id);
    assert.equal(list[0].service, svc._id);
    assert.match(list[0].message, /Customer One/);
    assert.equal((await mine(c1)).length, 0);
  });

  test('an idempotent replay of the same booking request does not notify twice', async () => {
    const body = s.bookingBody(svc._id);
    const headers = { 'Idempotency-Key': 'notif-key-0001' };
    const first = await h.request('POST', '/bookings', { token: c2.token, body, headers });
    const again = await h.request('POST', '/bookings', { token: c2.token, body, headers });
    status(first, 201);
    status(again, 200);
    assert.equal(await Notification.countDocuments({ recipient: provider.user._id, booking: first.body.data.booking._id }), 1);
  });

  test('accepted -> in_progress -> completed each notify the customer', async () => {
    const booking = await s.mustPlace(c1, svc._id);
    await s.advance(provider, booking._id, ['accepted']);
    await s.advance(provider, booking._id, ['in_progress']);
    await s.advance(provider, booking._id, ['completed']);
    const forBooking = (await mine(c1, '?limit=50')).filter((n) => n.booking === booking._id);
    assert.deepEqual(forBooking.map((n) => n.type).sort(), ['booking_accepted', 'booking_completed', 'booking_status_changed']);
    assert.equal((await mine(provider, '?limit=50')).filter((n) => n.booking === booking._id).length, 1, 'provider only got "received"');
  });

  test('rejected notifies the customer and includes the reason', async () => {
    const booking = await s.mustPlace(c1, svc._id);
    status(await s.providerSetStatus(provider, booking._id, 'rejected', 'Fully booked that day'), 200);
    const n = (await ofType(c1, 'booking_rejected')).find((x) => x.booking === booking._id);
    assert.ok(n);
    assert.match(n.message, /Fully booked that day/);
  });

  test('customer cancellation notifies the provider; provider cancellation notifies the customer', async () => {
    const b1 = await s.mustPlace(c1, svc._id);
    status(await send('PATCH', `/bookings/${b1._id}/cancel`, c1, { reason: 'Plans changed' }), 200);
    const forProvider = (await ofType(provider, 'booking_cancelled')).filter((x) => x.booking === b1._id);
    assert.equal(forProvider.length, 1);
    assert.equal((await ofType(c1, 'booking_cancelled')).filter((x) => x.booking === b1._id).length, 0);

    const b2 = await s.mustPlace(c1, svc._id);
    await s.advance(provider, b2._id, ['accepted']);
    status(await s.providerSetStatus(provider, b2._id, 'cancelled', 'Tools broken'), 200);
    const forCustomer = (await ofType(c1, 'booking_cancelled')).filter((x) => x.booking === b2._id);
    assert.equal(forCustomer.length, 1);
    assert.match(forCustomer[0].message, /Tools broken/);
  });

  test('admin cancel notifies both parties; admin force-complete notifies both', async () => {
    const b1 = await s.mustPlace(c2, svc._id);
    status(await send('PATCH', `/admin/bookings/${b1._id}/status`, admin, { status: 'cancelled', note: 'Dispute resolved' }), 200);
    assert.equal((await ofType(c2, 'booking_cancelled')).filter((x) => x.booking === b1._id).length, 1);
    assert.equal((await ofType(provider, 'booking_cancelled')).filter((x) => x.booking === b1._id).length, 1);

    const b2 = await s.mustPlace(c2, svc._id);
    await s.advance(provider, b2._id, ['accepted', 'in_progress']);
    status(await send('PATCH', `/admin/bookings/${b2._id}/status`, admin, { status: 'completed', note: 'Work confirmed by both sides' }), 200);
    assert.equal((await ofType(c2, 'booking_completed')).filter((x) => x.booking === b2._id).length, 1);
    assert.equal((await ofType(provider, 'booking_completed')).filter((x) => x.booking === b2._id).length, 1);
  });

  test('a new review notifies the provider only; a failed/duplicate review does not', async () => {
    const booking = await s.completedBooking(c1, provider, svc._id);
    const res = await send('POST', '/reviews', c1, { bookingId: booking._id, rating: 4, comment: 'Good job overall' });
    status(res, 201);
    const list = (await ofType(provider, 'review_received')).filter((n) => n.booking === booking._id);
    assert.equal(list.length, 1);
    assert.match(list[0].message, /4-star/);
    assert.doesNotMatch(list[0].message, /Good job overall/, 'review text is not copied into the notification');

    status(await send('POST', '/reviews', c1, { bookingId: booking._id, rating: 5 }), 409);
    assert.equal(await Notification.countDocuments({ recipient: provider.user._id, type: 'review_received', booking: booking._id }), 1);
  });

  test('a notification failure never breaks the workflow that caused it', async () => {
    const original = Notification.create;
    const logged = console.error;
    Notification.create = async () => { throw new Error('simulated notification outage'); };
    console.error = () => {};
    try {
      const res = await s.placeBooking(c2, svc._id);
      status(res, 201);
    } finally {
      Notification.create = original;
      console.error = logged;
    }
  });

  test('concurrent identical events are stored once (unique event key)', async () => {
    const key = 'test:concurrent:event';
    const make = () => Notification.create({
      recipient: c1.user._id, type: 'booking_accepted', title: 't', message: 'm', dedupeKey: key,
    }).then(() => 'created', (e) => (e.code === 11000 ? 'duplicate' : Promise.reject(e)));
    const results = await Promise.all([make(), make(), make(), make()]);
    assert.equal(results.filter((r) => r === 'created').length, 1);
    assert.equal(await Notification.countDocuments({ dedupeKey: key }), 1);
    await Notification.deleteMany({ dedupeKey: key });
  });
});

describe('listing, unread count, read state', () => {
  let user;
  let ids;
  before(async () => {
    user = await h.createUser('customer', { name: 'Reader' });
    const docs = [];
    for (let i = 0; i < 5; i += 1) {
      docs.push({
        recipient: user.user._id, type: i % 2 ? 'booking_accepted' : 'booking_rejected', title: `T${i}`, message: `M${i}`,
        dedupeKey: `list:${user.user._id}:${i}`, createdAt: new Date(Date.now() - (5 - i) * 60000),
      });
    }
    ids = (await Notification.insertMany(docs, { timestamps: false })).map((d) => String(d._id));
  });

  test('requires authentication', async () => {
    for (const [m, p] of [['GET', '/notifications'], ['GET', '/notifications/unread-count'], ['PATCH', '/notifications/read-all'],
      ['PATCH', `/notifications/${MISSING_ID}/read`], ['DELETE', `/notifications/${MISSING_ID}`]]) {
      status(await h.request(m, p), 401, `${m} ${p}`);
    }
  });

  test('lists newest first with pagination and the unread count', async () => {
    const res = await get('/notifications?limit=2', user);
    status(res, 200);
    assert.deepEqual(res.body.data.notifications.map((n) => n.title), ['T4', 'T3']);
    assert.equal(res.body.data.unreadCount, 5);
    assert.deepEqual(res.body.pagination, { page: 1, limit: 2, total: 5, pages: 3 });
    const page3 = await get('/notifications?limit=2&page=3', user);
    assert.deepEqual(page3.body.data.notifications.map((n) => n.title), ['T0']);
  });

  test('filters by type and by read state', async () => {
    assert.equal((await mine(user, '?type=booking_accepted')).length, 2);
    assert.equal((await mine(user, '?isRead=false')).length, 5);
    assert.equal((await mine(user, '?isRead=true')).length, 0);
  });

  test('unread-count returns the number of unread notifications', async () => {
    assert.equal(await unread(user), 5);
  });

  test('mark one as read: sets isRead/readAt, lowers the count, is idempotent', async () => {
    const res = await send('PATCH', `/notifications/${ids[0]}/read`, user);
    status(res, 200);
    assert.equal(res.body.data.notification.isRead, true);
    const readAt = res.body.data.notification.readAt;
    assert.ok(readAt);
    assert.equal(await unread(user), 4);

    const again = await send('PATCH', `/notifications/${ids[0]}/read`, user);
    status(again, 200);
    assert.equal(again.body.data.notification.readAt, readAt, 'readAt keeps the first read time');
    assert.equal(await unread(user), 4);
    assert.equal((await mine(user, '?isRead=true')).length, 1);
  });

  test('mark all as read updates only the caller\'s unread notifications', async () => {
    const bystander = await h.createUser('customer');
    await Notification.create({ recipient: bystander.user._id, type: 'booking_accepted', title: 't', message: 'm', dedupeKey: `by:${bystander.user._id}` });

    const res = await send('PATCH', '/notifications/read-all', user);
    status(res, 200);
    assert.equal(res.body.data.updated, 4);
    assert.equal(await unread(user), 0);
    assert.equal(await unread(bystander), 1, 'someone else\'s notifications are untouched');

    const empty = await send('PATCH', '/notifications/read-all', user);
    assert.equal(empty.body.data.updated, 0);
  });

  test('the owner can delete a notification; it is gone afterwards', async () => {
    status(await send('DELETE', `/notifications/${ids[1]}`, user), 200);
    assert.equal((await mine(user, '?limit=50')).length, 4);
    status(await send('DELETE', `/notifications/${ids[1]}`, user), 404);
  });

  test('invalid list parameters are rejected (400)', async () => {
    for (const q of ['page=0', 'page=abc', 'limit=0', 'limit=51', 'isRead=maybe', 'type=nope', 'type[$ne]=x', 'isRead[$ne]=true']) {
      status(await get(`/notifications?${q}`, user), 400, q);
    }
  });
});

describe('ownership and input safety', () => {
  let a;
  let b;
  let noteId;
  before(async () => {
    a = await h.createUser('customer');
    b = await h.createUser('provider');
    noteId = String((await Notification.create({ recipient: a.user._id, type: 'booking_accepted', title: 'Private', message: 'Private message', dedupeKey: `own:${a.user._id}` }))._id);
  });

  test('other users get 404 (not 403) when reading, marking or deleting someone else\'s notification', async () => {
    status(await send('PATCH', `/notifications/${noteId}/read`, b), 404);
    status(await send('DELETE', `/notifications/${noteId}`, b), 404);
    status(await send('PATCH', `/notifications/${noteId}/read`, admin), 404, 'admin cannot touch private notifications');
    status(await send('DELETE', `/notifications/${noteId}`, admin), 404);
    const stored = await Notification.findById(noteId);
    assert.ok(stored);
    assert.equal(stored.isRead, false);
  });

  test('lists never include another user\'s notifications (admin included)', async () => {
    assert.equal((await mine(b)).length, 0);
    assert.ok((await mine(admin, '?limit=50')).every((n) => n.title !== 'Private'));
    assert.equal(await unread(b), 0);
  });

  test('a recipient cannot be injected through the query string', async () => {
    const res = await get(`/notifications?recipient=${a.user._id}`, b);
    status(res, 200);
    assert.equal(res.body.data.notifications.length, 0);
    const op = await get('/notifications?recipient[$ne]=x', b);
    assert.ok([200, 400].includes(op.status));
    assert.equal((op.body.data ? op.body.data.notifications : []).length, 0);
  });

  test('invalid IDs are rejected with 400, unknown IDs with 404', async () => {
    for (const id of ['abc', '123', 'undefined', '%7B%22%24ne%22%3Anull%7D']) {
      status(await send('PATCH', `/notifications/${id}/read`, a), 400, id);
      status(await send('DELETE', `/notifications/${id}`, a), 400, id);
    }
    status(await send('PATCH', `/notifications/${MISSING_ID}/read`, a), 404);
    status(await send('DELETE', `/notifications/${MISSING_ID}`, a), 404);
  });

  test('a body cannot change what is marked read (body is ignored)', async () => {
    const res = await send('PATCH', `/notifications/${noteId}/read`, a, { recipient: String(b.user._id), message: 'hacked', isRead: false });
    status(res, 200);
    const stored = await Notification.findById(noteId);
    assert.equal(String(stored.recipient), String(a.user._id));
    assert.equal(stored.message, 'Private message');
    assert.equal(stored.isRead, true);
  });

  test('responses do not leak internal fields', async () => {
    const [n] = await mine(a);
    assert.deepEqual(Object.keys(n).sort(), ['_id', 'createdAt', 'isRead', 'message', 'readAt', 'recipient', 'title', 'type', 'updatedAt'].sort());
  });
});

describe('admin notification statistics', () => {
  test('admins get counts only; customers and providers are refused', async () => {
    status(await get('/admin/notifications/stats'), 401);
    status(await get('/admin/notifications/stats', c1), 403);
    status(await get('/admin/notifications/stats', provider), 403);
    const res = await get('/admin/notifications/stats', admin);
    status(res, 200);
    const stats = res.body.data.stats;
    assert.equal(stats.total, await Notification.countDocuments());
    assert.equal(stats.unread, await Notification.countDocuments({ isRead: false }));
    assert.equal(stats.read + stats.unread, stats.total);
    assert.ok(stats.byType.booking_received >= 1);
    assert.equal(stats.byType.review_received >= 1, true);
    assert.deepEqual(Object.keys(stats).sort(), ['byType', 'last24Hours', 'last7Days', 'read', 'total', 'unread']);
    assert.doesNotMatch(JSON.stringify(res.body), /Private message|recipient/);
  });

  test('there is no admin route that lists or reads private notifications', async () => {
    for (const p of ['/admin/notifications', `/admin/notifications/${MISSING_ID}`, '/admin/notifications/logs']) {
      const res = await get(p, admin);
      assert.ok([404].includes(res.status), `${p} -> ${res.status}`);
    }
  });
});

test('the notification service has no dependency on the booking/review/provider services', () => {
  const source = require('node:fs').readFileSync(require.resolve('../src/services/notificationService'), 'utf8');
  assert.doesNotMatch(source, /require\('\.\/(booking|review|provider|service)Service'\)/);
  assert.equal(typeof notificationService.notifyBookingCreated, 'function');
});
