// Module 3: Provider Management
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const ObjectIdLike = '64b7f0f0f0f0f0f0f0f0f0f0';
let admin;
let customer;
let provider;
let provider2;
let cat1;
let cat2;
let inactiveCat;
let providerId; // profile id of `provider`

const validProfile = () => ({
  businessName: 'Ali Plumbing Works',
  bio: 'Fast and reliable plumbing.',
  phone: '03211234567',
  profileImage: 'https://example.com/ali.png',
  serviceAreas: ['Rawalpindi', 'Islamabad'],
  categories: [String(cat1._id)],
  experienceYears: 5,
});

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
  customer = await h.createUser('customer');
  provider = await h.createUser('provider');
  provider2 = await h.createUser('provider');
  cat1 = await h.createCategory('Plumbing');
  cat2 = await h.createCategory('Electrical');
  inactiveCat = await h.createCategory('Old Service', { isActive: false });
});
after(h.stop);

describe('access control', () => {
  test('unauthenticated requests get 401 on every endpoint', async () => {
    const calls = [
      ['POST', '/providers/profile'],
      ['GET', '/providers/me'],
      ['PUT', '/providers/me'],
      ['PATCH', '/providers/me/availability'],
      ['GET', '/admin/providers'],
      ['GET', `/admin/providers/${ObjectIdLike}`],
      ['PATCH', `/admin/providers/${ObjectIdLike}/verification`],
      ['PATCH', `/admin/providers/${ObjectIdLike}/status`],
    ];
    for (const [method, path] of calls) {
      const res = await h.request(method, path, method === 'GET' ? {} : { body: {} });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });

  test('invalid token gets 401', async () => {
    assert.equal((await h.request('GET', '/providers/me', { token: 'garbage' })).status, 401);
  });

  test('customers cannot use provider endpoints (403)', async () => {
    assert.equal((await h.request('POST', '/providers/profile', { token: customer.token, body: validProfile() })).status, 403);
    assert.equal((await h.request('GET', '/providers/me', { token: customer.token })).status, 403);
    assert.equal((await h.request('PUT', '/providers/me', { token: customer.token, body: { bio: 'x' } })).status, 403);
    assert.equal((await h.request('PATCH', '/providers/me/availability', { token: customer.token, body: { isAvailable: false } })).status, 403);
  });

  test('customers and providers cannot use admin endpoints (403)', async () => {
    for (const who of [customer, provider]) {
      assert.equal((await h.request('GET', '/admin/providers', { token: who.token })).status, 403);
      assert.equal((await h.request('GET', `/admin/providers/${ObjectIdLike}`, { token: who.token })).status, 403);
      assert.equal((await h.request('PATCH', `/admin/providers/${ObjectIdLike}/verification`, { token: who.token, body: { verificationStatus: 'verified' } })).status, 403);
      assert.equal((await h.request('PATCH', `/admin/providers/${ObjectIdLike}/status`, { token: who.token, body: { isActive: false } })).status, 403);
    }
  });

  test('admin cannot use provider-only endpoints', async () => {
    assert.equal((await h.request('GET', '/providers/me', { token: admin.token })).status, 403);
  });
});

describe('profile creation', () => {
  test('viewing own profile before creating one returns 404', async () => {
    const res = await h.request('GET', '/providers/me', { token: provider.token });
    assert.equal(res.status, 404);
  });

  test('rejects invalid input with field-level errors', async () => {
    const cases = [
      [{}, 'businessName'],
      [{ ...validProfile(), businessName: 'A' }, 'businessName'],
      [{ ...validProfile(), businessName: '<script>x</script>' }, 'businessName'],
      [{ ...validProfile(), phone: 'abc' }, 'phone'],
      [{ ...validProfile(), serviceAreas: [] }, 'serviceAreas'],
      [{ ...validProfile(), serviceAreas: 'Rawalpindi' }, 'serviceAreas'],
      [{ ...validProfile(), serviceAreas: ['<b>'] }, 'serviceAreas[0]'],
      [{ ...validProfile(), categories: [] }, 'categories'],
      [{ ...validProfile(), categories: ['not-an-id'] }, 'categories[0]'],
      [{ ...validProfile(), experienceYears: -1 }, 'experienceYears'],
      [{ ...validProfile(), experienceYears: 99 }, 'experienceYears'],
      [{ ...validProfile(), experienceYears: 'ten' }, 'experienceYears'],
      [{ ...validProfile(), profileImage: 'javascript:alert(1)' }, 'profileImage'],
      [{ ...validProfile(), bio: 'x'.repeat(1001) }, 'bio'],
      [{ ...validProfile(), isAvailable: 'yes' }, 'isAvailable'],
    ];
    for (const [body, field] of cases) {
      const res = await h.request('POST', '/providers/profile', { token: provider.token, body });
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
      assert.ok(res.body.errors.some((e) => e.field === field), `expected error on ${field}, got ${JSON.stringify(res.body.errors)}`);
    }
  });

  test('rejects non-existent and inactive categories', async () => {
    const missing = await h.request('POST', '/providers/profile', {
      token: provider.token, body: { ...validProfile(), categories: [ObjectIdLike] },
    });
    assert.equal(missing.status, 400);
    const inactive = await h.request('POST', '/providers/profile', {
      token: provider.token, body: { ...validProfile(), categories: [String(inactiveCat._id)] },
    });
    assert.equal(inactive.status, 400);
    assert.equal(inactive.body.errors[0].field, 'categories');
  });

  test('provider cannot set verification / status / rating on creation (403)', async () => {
    for (const extra of [
      { verificationStatus: 'verified' },
      { isActive: false },
      { averageRating: 5 },
      { totalReviews: 100 },
      { user: String(customer.user._id) },
    ]) {
      const res = await h.request('POST', '/providers/profile', {
        token: provider.token, body: { ...validProfile(), ...extra },
      });
      assert.equal(res.status, 403, JSON.stringify(extra));
    }
    assert.equal((await h.request('GET', '/providers/me', { token: provider.token })).status, 404);
  });

  test('creates a profile with safe defaults', async () => {
    const res = await h.request('POST', '/providers/profile', { token: provider.token, body: validProfile() });
    assert.equal(res.status, 201);
    const p = res.body.data.provider;
    providerId = p._id;
    assert.equal(p.businessName, 'Ali Plumbing Works');
    assert.equal(p.verificationStatus, 'pending');
    assert.equal(p.isAvailable, true);
    assert.equal(p.isActive, true);
    assert.equal(p.averageRating, 0);
    assert.equal(p.totalReviews, 0);
    assert.equal(p.experienceYears, 5);
    assert.deepEqual(p.serviceAreas, ['Rawalpindi', 'Islamabad']);
    assert.equal(p.categories[0].name, 'Plumbing');
    assert.equal(String(p.user), String(provider.user._id));
    assert.ok(p.createdAt && p.updatedAt);
    assert.equal(p.__v, undefined);
  });

  test('duplicate profile creation is rejected (409)', async () => {
    const res = await h.request('POST', '/providers/profile', { token: provider.token, body: validProfile() });
    assert.equal(res.status, 409);
  });

  test('phone falls back to the registration phone; duplicate areas/categories are collapsed', async () => {
    const res = await h.request('POST', '/providers/profile', {
      token: provider2.token,
      body: {
        businessName: 'Bright Electric',
        serviceAreas: ['Lahore', 'lahore', 'Karachi'],
        categories: [String(cat2._id), String(cat2._id)],
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.provider.phone, '03001234567');
    assert.deepEqual(res.body.data.provider.serviceAreas, ['Lahore', 'Karachi']);
    assert.equal(res.body.data.provider.categories.length, 1);
  });
});

describe('own profile retrieval and update', () => {
  test('provider views own profile', async () => {
    const res = await h.request('GET', '/providers/me', { token: provider.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.provider._id, providerId);
  });

  test("a provider only ever sees their own profile (no route exposes another's)", async () => {
    const mine = await h.request('GET', '/providers/me', { token: provider2.token });
    assert.notEqual(mine.body.data.provider._id, providerId);
    assert.equal(mine.body.data.provider.businessName, 'Bright Electric');
    // There is no provider-facing route by id: it must not resolve.
    assert.equal((await h.request('GET', `/providers/${providerId}`, { token: provider2.token })).status, 404);
    assert.equal((await h.request('GET', `/admin/providers/${providerId}`, { token: provider2.token })).status, 403);
  });

  test('updates allowed fields', async () => {
    const res = await h.request('PUT', '/providers/me', {
      token: provider.token,
      body: { businessName: 'Ali & Sons Plumbing', experienceYears: 8, serviceAreas: ['Rawalpindi'], categories: [String(cat1._id), String(cat2._id)] },
    });
    assert.equal(res.status, 200);
    const p = res.body.data.provider;
    assert.equal(p.businessName, 'Ali & Sons Plumbing');
    assert.equal(p.experienceYears, 8);
    assert.deepEqual(p.serviceAreas, ['Rawalpindi']);
    assert.equal(p.categories.length, 2);
    assert.equal(p.bio, 'Fast and reliable plumbing.'); // untouched
  });

  test('empty string clears bio and profileImage', async () => {
    const res = await h.request('PUT', '/providers/me', { token: provider.token, body: { bio: '', profileImage: '' } });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.provider.bio, undefined);
    assert.equal(res.body.data.provider.profileImage, undefined);
  });

  test('update rejects empty body and invalid values', async () => {
    assert.equal((await h.request('PUT', '/providers/me', { token: provider.token, body: {} })).status, 400);
    assert.equal((await h.request('PUT', '/providers/me', { token: provider.token, body: { phone: '12' } })).status, 400);
    assert.equal((await h.request('PUT', '/providers/me', { token: provider.token, body: { categories: [String(inactiveCat._id)] } })).status, 400);
  });

  test('provider cannot change verification status, account status or ratings (403)', async () => {
    for (const body of [
      { verificationStatus: 'verified' },
      { verificationNote: 'trust me' },
      { isActive: false },
      { averageRating: 5 },
      { totalReviews: 999 },
      { user: String(provider2.user._id) },
      { role: 'admin' },
    ]) {
      const res = await h.request('PUT', '/providers/me', { token: provider.token, body: { bio: 'hi', ...body } });
      assert.equal(res.status, 403, JSON.stringify(body));
    }
    const me = await h.request('GET', '/providers/me', { token: provider.token });
    assert.equal(me.body.data.provider.verificationStatus, 'pending');
    assert.equal(me.body.data.provider.averageRating, 0);
  });

  test('updates availability; rejects non-boolean values', async () => {
    const off = await h.request('PATCH', '/providers/me/availability', { token: provider.token, body: { isAvailable: false } });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.provider.isAvailable, false);
    const on = await h.request('PATCH', '/providers/me/availability', { token: provider.token, body: { isAvailable: true } });
    assert.equal(on.body.data.provider.isAvailable, true);
    for (const bad of [{}, { isAvailable: 'false' }, { isAvailable: 1 }]) {
      assert.equal((await h.request('PATCH', '/providers/me/availability', { token: provider.token, body: bad })).status, 400);
    }
  });

  test('provider without a profile gets 404 on update / availability', async () => {
    const fresh = await h.createUser('provider');
    assert.equal((await h.request('PUT', '/providers/me', { token: fresh.token, body: { bio: 'x' } })).status, 404);
    assert.equal((await h.request('PATCH', '/providers/me/availability', { token: fresh.token, body: { isAvailable: false } })).status, 404);
  });
});

describe('admin management', () => {
  test('admin lists providers with owner details and pagination', async () => {
    const res = await h.request('GET', '/admin/providers', { token: admin.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.providers.length, 2);
    assert.equal(res.body.pagination.total, 2);
    assert.ok(res.body.data.providers[0].user.email);
    assert.equal(res.body.data.providers[0].user.password, undefined);
  });

  test('admin views one provider; bad / unknown ids handled', async () => {
    const ok = await h.request('GET', `/admin/providers/${providerId}`, { token: admin.token });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.provider.user.role, 'provider');
    assert.equal((await h.request('GET', '/admin/providers/not-an-id', { token: admin.token })).status, 400);
    assert.equal((await h.request('GET', `/admin/providers/${ObjectIdLike}`, { token: admin.token })).status, 404);
  });

  test('verification: validation rules', async () => {
    const url = `/admin/providers/${providerId}/verification`;
    assert.equal((await h.request('PATCH', url, { token: admin.token, body: {} })).status, 400);
    assert.equal((await h.request('PATCH', url, { token: admin.token, body: { verificationStatus: 'pending' } })).status, 400);
    assert.equal((await h.request('PATCH', url, { token: admin.token, body: { verificationStatus: 'bogus' } })).status, 400);
    const noReason = await h.request('PATCH', url, { token: admin.token, body: { verificationStatus: 'rejected' } });
    assert.equal(noReason.status, 400);
    assert.equal(noReason.body.errors[0].field, 'note');
    assert.equal((await h.request('PATCH', '/admin/providers/bad/verification', { token: admin.token, body: { verificationStatus: 'verified' } })).status, 400);
    assert.equal((await h.request('PATCH', `/admin/providers/${ObjectIdLike}/verification`, { token: admin.token, body: { verificationStatus: 'verified' } })).status, 404);
  });

  test('admin rejects then verifies a provider', async () => {
    const url = `/admin/providers/${providerId}/verification`;
    const rejected = await h.request('PATCH', url, { token: admin.token, body: { verificationStatus: 'rejected', note: 'Documents unclear' } });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.data.provider.verificationStatus, 'rejected');
    assert.equal(rejected.body.data.provider.verificationNote, 'Documents unclear');
    assert.equal(rejected.body.data.provider.verifiedAt, undefined);

    // the provider can SEE the outcome but still cannot change it
    const mine = await h.request('GET', '/providers/me', { token: provider.token });
    assert.equal(mine.body.data.provider.verificationStatus, 'rejected');
    assert.equal(mine.body.data.provider.verificationNote, 'Documents unclear');

    const verified = await h.request('PATCH', url, { token: admin.token, body: { verificationStatus: 'verified' } });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.data.provider.verificationStatus, 'verified');
    assert.ok(verified.body.data.provider.verifiedAt);
    assert.equal(verified.body.data.provider.verificationNote, undefined);
  });

  test('deactivating a provider blocks their access; reactivating restores it', async () => {
    const url = `/admin/providers/${providerId}/status`;
    assert.equal((await h.request('PATCH', url, { token: admin.token, body: {} })).status, 400);
    assert.equal((await h.request('PATCH', url, { token: admin.token, body: { isActive: 'no' } })).status, 400);
    assert.equal((await h.request('PATCH', `/admin/providers/${ObjectIdLike}/status`, { token: admin.token, body: { isActive: false } })).status, 404);

    const off = await h.request('PATCH', url, { token: admin.token, body: { isActive: false } });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.provider.isActive, false);
    assert.equal(off.body.data.provider.user.isActive, false);

    // deactivated account can no longer use the API with an existing token
    assert.equal((await h.request('GET', '/providers/me', { token: provider.token })).status, 403);

    const on = await h.request('PATCH', url, { token: admin.token, body: { isActive: true } });
    assert.equal(on.body.data.provider.isActive, true);
    assert.equal((await h.request('GET', '/providers/me', { token: provider.token })).status, 200);
  });
});

describe('filtering, searching, sorting', () => {
  const list = async (qs) => (await h.request('GET', `/admin/providers${qs}`, { token: admin.token }));

  test('filters by verificationStatus', async () => {
    const verified = await list('?verificationStatus=verified');
    assert.equal(verified.body.data.providers.length, 1);
    assert.equal(verified.body.data.providers[0]._id, providerId);
    const pending = await list('?verificationStatus=pending');
    assert.equal(pending.body.data.providers.length, 1);
    assert.equal(pending.body.data.providers[0].businessName, 'Bright Electric');
    assert.equal((await list('?verificationStatus=bogus')).status, 400);
  });

  test('filters by availability and account status', async () => {
    await h.request('PATCH', '/providers/me/availability', { token: provider2.token, body: { isAvailable: false } });
    const unavailable = await list('?isAvailable=false');
    assert.equal(unavailable.body.data.providers.length, 1);
    assert.equal(unavailable.body.data.providers[0].businessName, 'Bright Electric');
    assert.equal((await list('?isAvailable=true')).body.data.providers.length, 1);
    assert.equal((await list('?isActive=true')).body.data.providers.length, 2);
    assert.equal((await list('?isAvailable=maybe')).status, 400);
    assert.equal((await list('?verificationStatus=pending&isAvailable=true')).body.data.providers.length, 0);
  });

  test('filters by category', async () => {
    const res = await list(`?category=${cat1._id}`);
    assert.equal(res.body.data.providers.length, 1);
    assert.equal((await list('?category=bad')).status, 400);
  });

  test('searches by business name, service area, owner name and email (case-insensitive)', async () => {
    assert.equal((await list('?q=bright')).body.data.providers.length, 1);
    assert.equal((await list('?q=PLUMBING')).body.data.providers.length, 1);
    assert.equal((await list('?q=karachi')).body.data.providers.length, 1);
    assert.equal((await list(`?q=${encodeURIComponent(provider.user.name)}`)).body.data.providers[0]._id, providerId);
    assert.equal((await list(`?q=${encodeURIComponent(provider2.user.email)}`)).body.data.providers.length, 1);
    assert.equal((await list('?q=zzzznothing')).body.data.providers.length, 0);
  });

  test('regex characters in search are treated literally', async () => {
    const res = await list('?q=' + encodeURIComponent('.*'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.providers.length, 0);
  });

  test('pagination and sorting', async () => {
    const page = await list('?limit=1&page=2&sort=businessName');
    assert.equal(page.status, 200);
    assert.equal(page.body.data.providers.length, 1);
    assert.equal(page.body.pagination.pages, 2);
    assert.equal(page.body.data.providers[0].businessName, 'Bright Electric'); // 2nd alphabetically
    assert.equal((await list('?limit=500')).status, 400);
    assert.equal((await list('?page=0')).status, 400);
    assert.equal((await list('?sort=password')).status, 400);
  });

  test('NoSQL operator injection in filters is rejected or neutralised', async () => {
    const res = await h.request('GET', '/admin/providers?verificationStatus[$ne]=x', { token: admin.token });
    assert.ok([200, 400].includes(res.status));
    assert.notEqual(res.status, 500);
  });
});
