// Regression: Module 1 (authentication) keeps working.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

before(h.start);
after(h.stop);

test('register, login and /auth/me work', async () => {
  const email = `reg-${Date.now()}@example.com`;
  const reg = await h.request('POST', '/auth/register', {
    body: { name: 'Reg User', email, password: 'Password123', role: 'provider', phone: '03001234567' },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.data.user.role, 'provider');
  assert.equal(reg.body.data.user.password, undefined);

  const login = await h.request('POST', '/auth/login', { body: { email, password: 'Password123' } });
  assert.equal(login.status, 200);

  const me = await h.request('GET', '/auth/me', { token: login.body.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.email, email);
});

test('admin role cannot be self-assigned; bad login and missing token are rejected', async () => {
  const admin = await h.request('POST', '/auth/register', {
    body: { name: 'Evil', email: `evil-${Date.now()}@example.com`, password: 'Password123', role: 'admin' },
  });
  assert.equal(admin.status, 403);
  const bad = await h.request('POST', '/auth/login', { body: { email: 'nobody@example.com', password: 'Password123' } });
  assert.equal(bad.status, 401);
  assert.equal((await h.request('GET', '/auth/me')).status, 401);
});
