// Regression: a customer cancelling while the provider accepts must never see a spurious 409
// (the status change is re-evaluated after losing the compare-and-set).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const s = require('./scenario');
let admin, c1, pA, svc;
before(async () => {
  await h.start();
  admin = await h.createUser('admin'); c1 = await h.createUser('customer');
  const cat = await h.createCategory('Plumbing');
  pA = await s.verifiedProvider(admin, 'Alpha', [cat]);
  svc = await s.createService(pA, cat);
});
after(h.stop);
test('40 cancel-vs-accept races never fail the cancel', async () => {
  const bad = [];
  for (let i = 0; i < 40; i += 1) {
    const b = await s.mustPlace(c1, svc._id);
    const [cancel, accept] = await Promise.all([
      h.request('PATCH', `/bookings/${b._id}/cancel`, { token: c1.token, body: {} }),
      s.providerSetStatus(pA, b._id, 'accepted'),
    ]);
    if (cancel.status !== 200 || ![200, 409].includes(accept.status)) bad.push([cancel.status, accept.status]);
    const final = (await h.request('GET', `/bookings/${b._id}`, { token: c1.token })).body.data.booking;
    if (final.status !== 'cancelled') bad.push(['final', final.status]);
  }
  assert.deepEqual(bad, []);
});
