// Regression: Module 2 (service categories) keeps working.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let admin;
let customer;

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
  customer = await h.createUser('customer');
});
after(h.stop);

test('public listing only shows active categories', async () => {
  await h.createCategory('Plumbing');
  await h.createCategory('Hidden Cat', { isActive: false });
  const res = await h.request('GET', '/categories');
  assert.equal(res.status, 200);
  const names = res.body.data.categories.map((c) => c.name);
  assert.ok(names.includes('Plumbing'));
  assert.ok(!names.includes('Hidden Cat'));
});

test('admin can create/update/deactivate; customer cannot', async () => {
  const created = await h.request('POST', '/admin/categories', { token: admin.token, body: { name: 'Carpentry' } });
  assert.equal(created.status, 201);
  const id = created.body.data.category._id;

  assert.equal((await h.request('POST', '/admin/categories', { token: customer.token, body: { name: 'Nope' } })).status, 403);
  assert.equal((await h.request('POST', '/admin/categories', { token: admin.token, body: { name: 'carpentry' } })).status, 409);

  const upd = await h.request('PUT', `/admin/categories/${id}`, { token: admin.token, body: { description: 'Wood work' } });
  assert.equal(upd.status, 200);
  const st = await h.request('PATCH', `/admin/categories/${id}/status`, { token: admin.token, body: { isActive: false } });
  assert.equal(st.body.data.category.isActive, false);
});

test('a category used by a provider profile cannot be deleted (Module 2 ↔ 3 integration)', async () => {
  const category = await h.createCategory('Electrical');
  const provider = await h.createUser('provider');
  const created = await h.request('POST', '/providers/profile', {
    token: provider.token,
    body: { businessName: 'Sparky', serviceAreas: ['Rawalpindi'], categories: [String(category._id)] },
  });
  assert.equal(created.status, 201);

  const blocked = await h.request('DELETE', `/admin/categories/${category._id}`, { token: admin.token });
  assert.equal(blocked.status, 409);

  const free = await h.createCategory('Unused Cat');
  assert.equal((await h.request('DELETE', `/admin/categories/${free._id}`, { token: admin.token })).status, 200);
});
