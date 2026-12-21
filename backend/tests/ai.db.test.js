// AI assistant against a REAL MongoDB test database (same bootstrap as the other module tests).
// Proves that retrieval follows the marketplace visibility rules and that the assistant can never
// change a booking. The AI provider is a local mock: no paid API is called.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startMockProvider, prepareEnv, completion } = require('./aiTestSupport');

let provider;
let h;
let s;
let admin; let customer; let otherCustomer;
let plumbing;
const ids = {};

const parsePrompt = (req) => JSON.parse(req.body.messages[1].content.split('\n')[1]);

before(async () => {
  provider = await startMockProvider();
  prepareEnv({ AI_BASE_URL: provider.baseUrl });
  h = require('./helpers'); // starts nothing yet; sets up the test environment
  s = require('./scenario');
  await h.start();

  admin = await h.createUser('admin');
  customer = await h.createUser('customer');
  otherCustomer = await h.createUser('customer');
  plumbing = await h.createCategory('Plumbing', { description: 'Leak repair, pipe fitting, taps, geysers and drainage.' });
  const retired = await h.createCategory('Retired Plumbing', { description: 'Old leak category.' });

  const make = async (key, title, { category = plumbing, categories = [category] } = {}) => {
    const p = await s.verifiedProvider(admin, `Provider ${key}`, categories);
    const svc = await s.createService(p, category, { title, description: `We fix every leak: ${key}.` });
    ids[key] = { provider: p, service: svc };
  };

  await make('eligible', 'Leak Repair Standard');
  await make('inactiveService', 'Leak Repair Inactive Service');
  await make('rejectedProvider', 'Leak Repair Rejected Provider');
  await make('deactivatedProvider', 'Leak Repair Deactivated Provider');
  await make('unavailableProvider', 'Leak Repair Unavailable Provider');
  await make('inactiveCategory', 'Leak Repair Inactive Category', { category: retired });

  // Now take every "ineligible" one out of the marketplace, through the real APIs.
  await h.request('PATCH', `/providers/services/${ids.inactiveService.service._id}/status`, { token: ids.inactiveService.provider.token, body: { isActive: false } });
  await h.request('PATCH', `/admin/providers/${ids.rejectedProvider.provider.profileId}/verification`, { token: admin.token, body: { verificationStatus: 'rejected', note: 'no' } });
  await h.request('PATCH', `/admin/providers/${ids.deactivatedProvider.provider.profileId}/status`, { token: admin.token, body: { isActive: false } });
  await h.request('PATCH', '/providers/me/availability', { token: ids.unavailableProvider.provider.token, body: { isAvailable: false } });
  await h.request('PATCH', `/admin/categories/${retired._id}/status`, { token: admin.token, body: { isActive: false } });
});

after(async () => {
  await h.stop();
  await provider.close();
});

beforeEach(() => {
  provider.reset();
  // "Model" that recommends EVERY candidate it was shown, so the response reveals exactly what retrieval allowed.
  provider.setHandler((body) => {
    const ctx = JSON.parse(body.messages[1].content.split('\n')[1]);
    return completion({
      intent: 'problem_description',
      reply: 'These services look relevant to a leak.',
      followUpQuestion: null,
      recommendedServices: ctx.candidateServices.map((c) => ({ serviceId: c.id, reason: 'Matches the leak problem.' })),
    });
  });
});

test('only marketplace-eligible services are retrieved: inactive service, rejected/deactivated/unavailable provider and inactive category are all excluded', async () => {
  const res = await h.request('POST', '/ai/recommendations', { token: customer.token, body: { problem: 'My kitchen water tap is leaking', limit: 5 } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const returned = res.body.data.recommendations.map((r) => r.service.id);
  assert.deepEqual(returned, [ids.eligible.service._id]);

  const promptText = provider.requests[0].body.messages[1].content;
  for (const key of ['inactiveService', 'rejectedProvider', 'deactivatedProvider', 'unavailableProvider', 'inactiveCategory']) {
    assert.ok(!promptText.includes(ids[key].service._id), `${key} must never reach the model`);
    assert.ok(!res.body.data.recommendations.some((r) => r.service.provider.businessName === `Provider ${key}`));
  }
  assert.ok(!promptText.includes('Retired Plumbing'), 'inactive categories are not listed either');
});

test('recommended services carry verified database fields and no private provider data', async () => {
  const res = await h.request('POST', '/ai/chat', { token: customer.token, body: { message: 'water tap leaking in my kitchen' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const rec = res.body.data.recommendations[0];
  assert.equal(rec.service.title, 'Leak Repair Standard');
  assert.equal(rec.service.price.amount, 1500);
  assert.equal(rec.service.category.name, 'Plumbing');
  assert.equal(rec.service.provider.businessName, 'Provider eligible');
  assert.equal(rec.service.provider.isAvailable, true);
  const text = JSON.stringify(res.body);
  assert.ok(!text.includes(ids.eligible.provider.user.email), 'provider e-mail must not be exposed');
  assert.ok(!/03001234567/.test(text), 'phone numbers must not be exposed');
  assert.ok(!('user' in rec.service) && !('providerUser' in rec.service));
});

test('a provider who becomes available again is recommended again', async () => {
  await h.request('PATCH', '/providers/me/availability', { token: ids.unavailableProvider.provider.token, body: { isAvailable: true } });
  const res = await h.request('POST', '/ai/recommendations', { token: customer.token, body: { problem: 'tap leaking', limit: 5 } });
  const returned = res.body.data.recommendations.map((r) => r.service.id).sort();
  assert.deepEqual(returned, [ids.eligible.service._id, ids.unavailableProvider.service._id].sort());
  await h.request('PATCH', '/providers/me/availability', { token: ids.unavailableProvider.provider.token, body: { isAvailable: false } });
});

test('no matching service in the real database: honest answer, provider not called', async () => {
  const res = await h.request('POST', '/ai/recommendations', { token: customer.token, body: { problem: 'zzz quantum flux capacitor' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.aiGenerated, false);
  assert.deepEqual(res.body.data.recommendations, []);
  assert.equal(provider.requests.length, 0);
});

test('Mongo operators and regex characters in a message are inert', async () => {
  assert.equal((await h.request('POST', '/ai/chat', { token: customer.token, body: { message: { $ne: null } } })).status, 400);
  const res = await h.request('POST', '/ai/chat', { token: customer.token, body: { message: '.* (a+)+$ [ tap leak' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
});

test('the assistant never changes bookings; status questions see only the caller\'s own bookings', async () => {
  const booking = await s.mustPlace(customer, ids.eligible.service._id);
  const others = await s.mustPlace(otherCustomer, ids.eligible.service._id);

  provider.setHandler(() => completion({ intent: 'faq', reply: 'Your booking is pending until the provider accepts it.', recommendedServices: [] }));
  const res = await h.request('POST', '/ai/chat', { token: customer.token, body: { message: 'What is the status of my booking?' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ctx = parsePrompt(provider.requests[0]);
  assert.deepEqual(ctx.customerBookings.map((b) => b.id), [booking._id]);
  assert.equal(ctx.customerBookings[0].status, 'pending');
  assert.ok(!provider.requests[0].body.messages[1].content.includes(others._id), "another customer's booking must not be visible");

  // Asking it to act changes nothing (and a reply claiming it acted would be rejected).
  provider.setHandler(() => completion({ reply: "I've cancelled your booking." }));
  const act = await h.request('POST', '/ai/chat', { token: customer.token, body: { message: 'Please cancel my booking now' } });
  assert.equal(act.status, 502);
  provider.setHandler(() => completion({ reply: 'I cannot cancel bookings. You can cancel it from your bookings while it is pending or accepted.' }));
  assert.equal((await h.request('POST', '/ai/chat', { token: customer.token, body: { message: 'Please cancel my booking now' } })).status, 200);
  const after = await h.request('GET', `/bookings/${booking._id}`, { token: customer.token });
  assert.equal(after.body.data.booking.status, 'pending');
});

test('only customers may use the assistant (provider and admin get 403)', async () => {
  for (const who of [ids.eligible.provider, admin]) {
    assert.equal((await h.request('POST', '/ai/chat', { token: who.token, body: { message: 'hi' } })).status, 403);
    assert.equal((await h.request('POST', '/ai/recommendations', { token: who.token, body: { problem: 'leak' } })).status, 403);
  }
  assert.equal((await h.request('POST', '/ai/chat', { body: { message: 'hi' } })).status, 401);
});

test('status endpoint works through the real stack', async () => {
  const res = await h.request('GET', '/ai/status');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.available, true);
});
