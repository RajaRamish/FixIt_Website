// Module 4: Service Management
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const MISSING_ID = '64b7f0f0f0f0f0f0f0f0f0f0';
let admin;
let customer;
let pA; // verified provider A (Plumbing + Electrical)
let pB; // verified provider B (Plumbing)
let pC; // pending provider C
let profileA;
let profileB;
let profileC;
let plumbing;
let electrical;
let carpentry; // active, but not in any provider profile
let retired; // inactive category
const svc = {}; // created services by key

const body = (over = {}) => ({
  title: 'Pipe Leak Repair',
  description: 'Fix leaking pipes and taps quickly.',
  category: String(plumbing._id),
  basePrice: 1500,
  priceType: 'fixed',
  estimatedDuration: 60,
  image: 'https://example.com/main.png',
  images: ['https://example.com/1.png', 'https://example.com/2.png'],
  ...over,
});

const createProfile = async (who, name, areas, categories) => {
  const res = await h.request('POST', '/providers/profile', {
    token: who.token,
    body: { businessName: name, serviceAreas: areas, categories: categories.map((c) => String(c._id)) },
  });
  assert.equal(res.status, 201);
  return res.body.data.provider._id;
};
const verify = (id, status = 'verified') =>
  h.request('PATCH', `/admin/providers/${id}/verification`, {
    token: admin.token, body: { verificationStatus: status, note: 'n/a' },
  });
const create = (who, over) => h.request('POST', '/providers/services', { token: who.token, body: body(over) });

before(async () => {
  await h.start();
  admin = await h.createUser('admin');
  customer = await h.createUser('customer');
  pA = await h.createUser('provider');
  pB = await h.createUser('provider');
  pC = await h.createUser('provider');
  plumbing = await h.createCategory('Plumbing');
  electrical = await h.createCategory('Electrical');
  carpentry = await h.createCategory('Carpentry');
  retired = await h.createCategory('Retired', { isActive: false });

  profileA = await createProfile(pA, 'Alpha Fixers', ['Rawalpindi', 'Islamabad'], [plumbing, electrical]);
  profileB = await createProfile(pB, 'Beta Works', ['Lahore'], [plumbing]);
  profileC = await createProfile(pC, 'Gamma Pending', ['Karachi'], [plumbing]);
  await verify(profileA);
  await verify(profileB);
});
after(h.stop);

describe('access control', () => {
  test('unauthenticated provider/admin endpoints return 401', async () => {
    const calls = [
      ['POST', '/providers/services'], ['GET', '/providers/services'],
      ['GET', `/providers/services/${MISSING_ID}`], ['PUT', `/providers/services/${MISSING_ID}`],
      ['PATCH', `/providers/services/${MISSING_ID}/status`], ['DELETE', `/providers/services/${MISSING_ID}`],
      ['GET', '/admin/services'], ['GET', `/admin/services/${MISSING_ID}`],
      ['PATCH', `/admin/services/${MISSING_ID}/status`], ['DELETE', `/admin/services/${MISSING_ID}`],
    ];
    for (const [method, path] of calls) {
      const res = await h.request(method, path, ['GET', 'DELETE'].includes(method) ? {} : { body: {} });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });

  test('customers and admins cannot use provider service endpoints (403)', async () => {
    for (const who of [customer, admin]) {
      assert.equal((await create(who)).status, 403);
      assert.equal((await h.request('GET', '/providers/services', { token: who.token })).status, 403);
      assert.equal((await h.request('PUT', `/providers/services/${MISSING_ID}`, { token: who.token, body: { title: 'Hax Hax' } })).status, 403);
      assert.equal((await h.request('PATCH', `/providers/services/${MISSING_ID}/status`, { token: who.token, body: { isActive: false } })).status, 403);
      assert.equal((await h.request('DELETE', `/providers/services/${MISSING_ID}`, { token: who.token })).status, 403);
    }
  });

  test('customers and providers cannot use admin service endpoints (403)', async () => {
    for (const who of [customer, pA]) {
      assert.equal((await h.request('GET', '/admin/services', { token: who.token })).status, 403);
      assert.equal((await h.request('GET', `/admin/services/${MISSING_ID}`, { token: who.token })).status, 403);
      assert.equal((await h.request('PATCH', `/admin/services/${MISSING_ID}/status`, { token: who.token, body: { isActive: false } })).status, 403);
      assert.equal((await h.request('DELETE', `/admin/services/${MISSING_ID}`, { token: who.token })).status, 403);
    }
  });

  test('provider without a profile cannot create services (404)', async () => {
    const fresh = await h.createUser('provider');
    assert.equal((await create(fresh)).status, 404);
    assert.equal((await h.request('GET', '/providers/services', { token: fresh.token })).status, 200);
  });
});

describe('creation', () => {
  test('creates a service with defaults, derived slug and correct references', async () => {
    const res = await create(pA);
    assert.equal(res.status, 201);
    const s = res.body.data.service;
    svc.leak = s._id;
    assert.equal(s.title, 'Pipe Leak Repair');
    assert.equal(s.slug, 'pipe-leak-repair');
    assert.equal(s.basePrice, 1500);
    assert.equal(s.priceType, 'fixed');
    assert.equal(s.estimatedDuration, 60);
    assert.equal(s.isActive, true);
    assert.equal(s.provider, profileA);
    assert.equal(s.user, String(pA.user._id));
    assert.equal(s.category.name, 'Plumbing');
    assert.deepEqual(s.images, ['https://example.com/1.png', 'https://example.com/2.png']);
    assert.ok(s.createdAt && s.updatedAt);
    assert.equal(s.__v, undefined);
  });

  test('priceType defaults to fixed; optional fields may be omitted', async () => {
    const res = await create(pA, {
      title: 'Minimal Service', priceType: undefined, estimatedDuration: undefined, image: undefined, images: undefined,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.service.priceType, 'fixed');
    assert.deepEqual(res.body.data.service.images, []);
    svc.minimal = res.body.data.service._id;
  });

  test('rejects invalid input with field-level errors', async () => {
    const cases = [
      [{ title: undefined }, 'title'],
      [{ title: 'ab' }, 'title'],
      [{ title: '<b>Hack</b>' }, 'title'],
      [{ title: '!!!' }, 'title'],
      [{ title: 'x'.repeat(101) }, 'title'],
      [{ description: undefined }, 'description'],
      [{ description: 'short' }, 'description'],
      [{ description: '<script>alert(1)</script> long enough' }, 'description'],
      [{ category: undefined }, 'category'],
      [{ category: 'nope' }, 'category'],
      [{ basePrice: undefined }, 'basePrice'],
      [{ basePrice: 0 }, 'basePrice'],
      [{ basePrice: -5 }, 'basePrice'],
      [{ basePrice: '1500' }, 'basePrice'],
      [{ basePrice: { $gt: 0 } }, 'basePrice'],
      [{ basePrice: 10.999 }, 'basePrice'],
      [{ basePrice: 99999999 }, 'basePrice'],
      [{ priceType: 'weekly' }, 'priceType'],
      [{ estimatedDuration: 2 }, 'estimatedDuration'],
      [{ estimatedDuration: 60.5 }, 'estimatedDuration'],
      [{ estimatedDuration: '60' }, 'estimatedDuration'],
      [{ image: 'javascript:alert(1)' }, 'image'],
      [{ images: 'https://example.com/a.png' }, 'images'],
      [{ images: Array(6).fill('https://example.com/a.png') }, 'images'],
      [{ images: ['not a url'] }, 'images[0]'],
      [{ isActive: 'yes' }, 'isActive'],
    ];
    for (const [over, field] of cases) {
      const res = await create(pA, { title: 'Valid Title', ...over });
      assert.equal(res.status, 400, JSON.stringify(over).slice(0, 80));
      assert.ok(res.body.errors.some((e) => e.field === field), `expected error on ${field}: ${JSON.stringify(res.body.errors)}`);
    }
  });

  test('accepts hourly and starting_from price types and decimal prices', async () => {
    const a = await create(pA, { title: 'Hourly Electrician', category: String(electrical._id), priceType: 'hourly', basePrice: 499.5 });
    assert.equal(a.status, 201);
    assert.equal(a.body.data.service.basePrice, 499.5);
    svc.hourly = a.body.data.service._id;
    const b = await create(pA, { title: 'Wiring From', category: String(electrical._id), priceType: 'starting_from', basePrice: 2000 });
    assert.equal(b.status, 201);
    svc.wiring = b.body.data.service._id;
  });

  test('duplicate title for the same provider is rejected (409, case-insensitive)', async () => {
    assert.equal((await create(pA)).status, 409);
    assert.equal((await create(pA, { title: 'pipe LEAK repair' })).status, 409);
    assert.equal((await create(pA, { title: 'Pipe-Leak Repair' })).status, 409); // same slug
  });

  test('another provider may use the same title', async () => {
    const res = await create(pB);
    assert.equal(res.status, 201);
    svc.leakB = res.body.data.service._id;
  });

  test('invalid category references are rejected', async () => {
    const missing = await create(pA, { title: 'Ghost Cat', category: MISSING_ID });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.errors[0].field, 'category');
    const inactive = await create(pA, { title: 'Retired Cat', category: String(retired._id) });
    assert.equal(inactive.status, 400);
    const notMine = await create(pA, { title: 'Wood Job', category: String(carpentry._id) });
    assert.equal(notMine.status, 400);
    assert.match(notMine.body.errors[0].message, /your provider profile/);
  });

  test('ownership / system fields in the body are rejected (403)', async () => {
    for (const extra of [
      { provider: profileB }, { providerId: profileB }, { user: String(pB.user._id) },
      { slug: 'custom-slug' }, { _id: MISSING_ID },
    ]) {
      const res = await create(pA, { title: 'Takeover Attempt', ...extra });
      assert.equal(res.status, 403, JSON.stringify(extra));
    }
  });

  test('unverified providers can create services (kept private until verified)', async () => {
    const res = await create(pC, { title: 'Pending Provider Service' });
    assert.equal(res.status, 201);
    svc.pending = res.body.data.service._id;
  });
});

describe('own services: retrieval', () => {
  test('provider lists only their own services', async () => {
    const res = await h.request('GET', '/providers/services', { token: pA.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.pagination.total, 4);
    assert.ok(res.body.data.services.every((s) => s.user === String(pA.user._id)));
    const other = await h.request('GET', '/providers/services', { token: pB.token });
    assert.equal(other.body.pagination.total, 1);
  });

  test('provider own list supports filters, search, sort and pagination', async () => {
    const t = pA.token;
    const l = (qs) => h.request('GET', `/providers/services${qs}`, { token: t });
    assert.equal((await l(`?category=${electrical._id}`)).body.data.services.length, 2);
    assert.equal((await l('?q=hourly')).body.data.services.length, 1);
    assert.equal((await l('?isActive=false')).body.data.services.length, 0);
    assert.equal((await l('?priceType=starting_from')).body.data.services.length, 1);
    const sorted = await l('?sort=-basePrice&limit=2');
    assert.deepEqual(sorted.body.data.services.map((s) => s.basePrice), [2000, 1500]);
    assert.equal(sorted.body.pagination.pages, 2);
    assert.equal((await l('?sort=bogus')).status, 400);
  });

  test('provider views one of their services', async () => {
    const res = await h.request('GET', `/providers/services/${svc.leak}`, { token: pA.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.service._id, svc.leak);
  });

  test("a provider cannot view another provider's service (404, existence not leaked)", async () => {
    assert.equal((await h.request('GET', `/providers/services/${svc.leakB}`, { token: pA.token })).status, 404);
    assert.equal((await h.request('GET', `/providers/services/${svc.leak}`, { token: pB.token })).status, 404);
  });

  test('invalid and unknown ids', async () => {
    assert.equal((await h.request('GET', '/providers/services/not-an-id', { token: pA.token })).status, 400);
    assert.equal((await h.request('GET', `/providers/services/${MISSING_ID}`, { token: pA.token })).status, 404);
  });
});

describe('own services: update, status, delete', () => {
  test('updates fields and regenerates slug', async () => {
    const res = await h.request('PUT', `/providers/services/${svc.minimal}`, {
      token: pA.token,
      body: { title: 'Minimal Service Plus', basePrice: 750.25, priceType: 'starting_from', estimatedDuration: 90, description: 'Updated description text.' },
    });
    assert.equal(res.status, 200);
    const s = res.body.data.service;
    assert.equal(s.title, 'Minimal Service Plus');
    assert.equal(s.slug, 'minimal-service-plus');
    assert.equal(s.basePrice, 750.25);
    assert.equal(s.priceType, 'starting_from');
    assert.equal(s.estimatedDuration, 90);
  });

  test('can change to another category from their profile; images / image can be cleared', async () => {
    const res = await h.request('PUT', `/providers/services/${svc.leak}`, {
      token: pA.token, body: { category: String(electrical._id), image: '', images: [] },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.service.category.name, 'Electrical');
    assert.equal(res.body.data.service.image, undefined);
    assert.deepEqual(res.body.data.service.images, []);
    await h.request('PUT', `/providers/services/${svc.leak}`, { token: pA.token, body: { category: String(plumbing._id) } });
  });

  test('keeping the same title on update is not a duplicate', async () => {
    const res = await h.request('PUT', `/providers/services/${svc.leak}`, { token: pA.token, body: { title: 'Pipe Leak Repair', basePrice: 1600 } });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.service.basePrice, 1600);
  });

  test('update rejects empty body, invalid values, duplicates and bad categories', async () => {
    const url = `/providers/services/${svc.leak}`;
    const put = (b) => h.request('PUT', url, { token: pA.token, body: b });
    assert.equal((await put({})).status, 400);
    assert.equal((await put({ basePrice: -1 })).status, 400);
    assert.equal((await put({ title: 'Hourly Electrician' })).status, 409);
    assert.equal((await put({ category: String(retired._id) })).status, 400);
    assert.equal((await put({ category: String(carpentry._id) })).status, 400);
    assert.equal((await put({ category: 'bad' })).status, 400);
    assert.equal((await h.request('PUT', '/providers/services/bad', { token: pA.token, body: { title: 'Valid Title' } })).status, 400);
  });

  test('ownership cannot be changed through update (403)', async () => {
    for (const extra of [{ provider: profileB }, { user: String(pB.user._id) }, { slug: 'x-y' }]) {
      assert.equal((await h.request('PUT', `/providers/services/${svc.leak}`, { token: pA.token, body: { title: 'Pipe Leak Repair', ...extra } })).status, 403);
    }
    const s = await h.request('GET', `/providers/services/${svc.leak}`, { token: pA.token });
    assert.equal(s.body.data.service.provider, profileA);
  });

  test("a provider cannot update, deactivate or delete another provider's service", async () => {
    const before = await h.request('GET', `/admin/services/${svc.leak}`, { token: admin.token });
    assert.equal((await h.request('PUT', `/providers/services/${svc.leak}`, { token: pB.token, body: { title: 'Stolen Service', basePrice: 1 } })).status, 404);
    assert.equal((await h.request('PATCH', `/providers/services/${svc.leak}/status`, { token: pB.token, body: { isActive: false } })).status, 404);
    assert.equal((await h.request('DELETE', `/providers/services/${svc.leak}`, { token: pB.token })).status, 404);
    const after = await h.request('GET', `/admin/services/${svc.leak}`, { token: admin.token });
    assert.deepEqual(after.body.data.service, before.body.data.service);
  });

  test('provider toggles service status; validates the flag', async () => {
    const url = `/providers/services/${svc.wiring}/status`;
    const off = await h.request('PATCH', url, { token: pA.token, body: { isActive: false } });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.service.isActive, false);
    const on = await h.request('PATCH', url, { token: pA.token, body: { isActive: true } });
    assert.equal(on.body.data.service.isActive, true);
    for (const bad of [{}, { isActive: 'false' }, { isActive: 0 }]) {
      assert.equal((await h.request('PATCH', url, { token: pA.token, body: bad })).status, 400);
    }
    assert.equal((await h.request('PATCH', `/providers/services/${MISSING_ID}/status`, { token: pA.token, body: { isActive: true } })).status, 404);
  });

  test('provider deletes own service', async () => {
    const tmp = await create(pA, { title: 'Temporary Service' });
    const id = tmp.body.data.service._id;
    const del = await h.request('DELETE', `/providers/services/${id}`, { token: pA.token });
    assert.equal(del.status, 200);
    assert.equal((await h.request('GET', `/providers/services/${id}`, { token: pA.token })).status, 404);
    assert.equal((await h.request('DELETE', `/providers/services/${id}`, { token: pA.token })).status, 404);
  });
});

describe('public listing and visibility rules', () => {
  // Setup extra data for filtering / sorting
  before(async () => {
    const mk = async (who, over) => (await create(who, over)).body.data.service._id;
    svc.cheap = await mk(pB, { title: 'Budget Tap Fix', description: 'Cheap tap fixing in Lahore.', basePrice: 300 });
    svc.premium = await mk(pB, { title: 'Premium Geyser Install', description: 'Premium geyser installation.', basePrice: 9000, priceType: 'starting_from' });
  });

  const list = (qs = '') => h.request('GET', `/services${qs}`);
  const titles = (res) => res.body.data.services.map((s) => s.title);

  test('is public (no token) and only shows eligible services', async () => {
    const res = await list('?limit=50');
    assert.equal(res.status, 200);
    const t = titles(res);
    assert.ok(t.includes('Pipe Leak Repair'));
    assert.ok(!t.includes('Pending Provider Service'), 'pending provider must be hidden');
    assert.equal(res.body.pagination.total, 7);
  });

  test('response exposes safe provider / category info only', async () => {
    const res = await list('?q=Hourly');
    const s = res.body.data.services[0];
    assert.equal(s.provider.businessName, 'Alpha Fixers');
    assert.equal(s.category.name, 'Electrical');
    assert.deepEqual(Object.keys(s.provider).sort(),
      ['_id', 'averageRating', 'businessName', 'experienceYears', 'isAvailable', 'profileImage', 'serviceAreas', 'totalReviews'].filter((k) => k in s.provider).sort());
    assert.equal(s.provider.phone, undefined);
    assert.equal(s.provider.user, undefined);
    assert.equal(s.user, undefined);
    assert.equal(s.__v, undefined);
  });

  test('inactive services are hidden', async () => {
    await h.request('PATCH', `/providers/services/${svc.wiring}/status`, { token: pA.token, body: { isActive: false } });
    const res = await list('?limit=50');
    assert.ok(!titles(res).includes('Wiring From'));
    assert.equal((await h.request('GET', `/services/${svc.wiring}`)).status, 404);
    await h.request('PATCH', `/providers/services/${svc.wiring}/status`, { token: pA.token, body: { isActive: true } });
    assert.equal((await h.request('GET', `/services/${svc.wiring}`)).status, 200);
  });

  test('services of rejected or pending providers are hidden; verifying makes them visible', async () => {
    assert.equal((await h.request('GET', `/services/${svc.pending}`)).status, 404);
    await verify(profileB, 'rejected');
    assert.equal((await h.request('GET', `/services/${svc.leakB}`)).status, 404);
    assert.ok(!titles(await list('?limit=50')).includes('Budget Tap Fix'));
    await verify(profileB, 'verified');
    assert.equal((await h.request('GET', `/services/${svc.leakB}`)).status, 200);

    await verify(profileC);
    assert.equal((await h.request('GET', `/services/${svc.pending}`)).status, 200);
    await verify(profileC, 'rejected');
    assert.equal((await h.request('GET', `/services/${svc.pending}`)).status, 404);
  });

  test('services of deactivated providers are hidden and return when reactivated', async () => {
    const off = await h.request('PATCH', `/admin/providers/${profileA}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal(off.status, 200);
    const res = await list('?limit=50');
    assert.ok(!titles(res).includes('Pipe Leak Repair') || res.body.data.services.every((s) => s.provider.businessName !== 'Alpha Fixers'));
    assert.equal((await h.request('GET', `/services/${svc.leak}`)).status, 404);
    await h.request('PATCH', `/admin/providers/${profileA}/status`, { token: admin.token, body: { isActive: true } });
    assert.equal((await h.request('GET', `/services/${svc.leak}`)).status, 200);
  });

  test('services in inactive categories are hidden', async () => {
    await h.request('PATCH', `/admin/categories/${electrical._id}/status`, { token: admin.token, body: { isActive: false } });
    const res = await list(`?limit=50`);
    assert.ok(!titles(res).includes('Hourly Electrician'));
    assert.equal((await h.request('GET', `/services/${svc.hourly}`)).status, 404);
    // the provider still sees their own service
    assert.equal((await h.request('GET', `/providers/services/${svc.hourly}`, { token: pA.token })).status, 200);
    await h.request('PATCH', `/admin/categories/${electrical._id}/status`, { token: admin.token, body: { isActive: true } });
    assert.equal((await h.request('GET', `/services/${svc.hourly}`)).status, 200);
  });

  test('service details by id', async () => {
    const res = await h.request('GET', `/services/${svc.leak}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.service.title, 'Pipe Leak Repair');
    assert.equal(res.body.data.service.provider.businessName, 'Alpha Fixers');
    assert.equal((await h.request('GET', '/services/not-an-id')).status, 400);
    assert.equal((await h.request('GET', `/services/${MISSING_ID}`)).status, 404);
  });

  test('filters by category, provider, price range and price type', async () => {
    assert.equal((await list(`?category=${electrical._id}`)).body.pagination.total, 2);
    assert.equal((await list(`?provider=${profileB}`)).body.pagination.total, 3);
    const range = await list('?minPrice=1000&maxPrice=2000');
    assert.deepEqual(titles(range).sort(), ['Pipe Leak Repair', 'Pipe Leak Repair', 'Wiring From'].sort());
    assert.equal((await list('?minPrice=5000')).body.pagination.total, 1);
    assert.equal((await list('?maxPrice=300')).body.data.services[0].title, 'Budget Tap Fix');
    assert.equal((await list('?priceType=hourly')).body.pagination.total, 1);
    assert.equal((await list(`?category=${carpentry._id}`)).body.pagination.total, 0);
  });

  test('filters by service area and provider availability', async () => {
    assert.equal((await list('?serviceArea=islamabad')).body.pagination.total, 4);
    assert.equal((await list('?serviceArea=Lahore')).body.pagination.total, 3);
    assert.equal((await list('?serviceArea=Nowhere')).body.pagination.total, 0);
    await h.request('PATCH', '/providers/me/availability', { token: pB.token, body: { isAvailable: false } });
    assert.equal((await list('?isAvailable=true')).body.pagination.total, 4);
    assert.equal((await list('?isAvailable=false')).body.pagination.total, 3);
    assert.equal((await list('?limit=50')).body.pagination.total, 7); // unavailable providers stay listed
    await h.request('PATCH', '/providers/me/availability', { token: pB.token, body: { isAvailable: true } });
  });

  test('searches title and description, case-insensitively', async () => {
    assert.deepEqual(titles(await list('?q=geyser')), ['Premium Geyser Install']);
    assert.deepEqual(titles(await list('?q=CHEAP')), ['Budget Tap Fix']); // description match
    assert.equal((await list('?q=zzzznothing')).body.pagination.total, 0);
  });

  test('regex characters and operator injection are harmless', async () => {
    const dot = await list('?q=' + encodeURIComponent('.*'));
    assert.equal(dot.status, 200);
    assert.equal(dot.body.pagination.total, 0);
    for (const qs of ['?category[$ne]=x', '?minPrice[$gt]=0', '?q[$regex]=.*', '?provider[$ne]=1', '?sort[$ne]=x', '?isAvailable[$ne]=true']) {
      const res = await list(qs);
      assert.ok(res.status < 500, `${qs} -> ${res.status}`);
    }
    // $-operators are stripped, so this behaves as an unfiltered request instead of leaking data
    const stripped = await list('?q[$regex]=.*&limit=50');
    assert.ok([200, 400].includes(stripped.status));
  });

  test('sorting by price, newest and rating', async () => {
    const asc = (await list('?sort=basePrice&limit=50')).body.data.services.map((s) => s.basePrice);
    assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
    const desc = (await list('?sort=-basePrice&limit=50')).body.data.services.map((s) => s.basePrice);
    assert.deepEqual(desc, [...asc].reverse());
    const newest = (await list('?limit=50')).body.data.services.map((s) => s.createdAt);
    assert.deepEqual(newest, [...newest].sort().reverse());
    const oldest = (await list('?sort=createdAt&limit=50')).body.data.services.map((s) => s.createdAt);
    assert.deepEqual(oldest, [...oldest].sort());

    // Ratings are maintained by a later module; set them directly to prove the sort works.
    const ProviderProfile = require('../src/models/ProviderProfile');
    await ProviderProfile.updateOne({ _id: profileA }, { averageRating: 4.8, totalReviews: 10 });
    await ProviderProfile.updateOne({ _id: profileB }, { averageRating: 3.2, totalReviews: 4 });
    const top = await list('?sort=-averageRating&limit=50');
    assert.equal(top.body.data.services[0].provider.businessName, 'Alpha Fixers');
    assert.equal(top.body.data.services[0].provider.averageRating, 4.8);
    const low = await list('?sort=averageRating&limit=50');
    assert.equal(low.body.data.services[0].provider.businessName, 'Beta Works');
  });

  test('pagination is consistent and has no overlap or gaps', async () => {
    const p1 = await list('?limit=3&page=1&sort=basePrice');
    const p2 = await list('?limit=3&page=2&sort=basePrice');
    const p3 = await list('?limit=3&page=3&sort=basePrice');
    assert.equal(p1.body.pagination.total, 7);
    assert.equal(p1.body.pagination.pages, 3);
    assert.equal(p1.body.data.services.length, 3);
    assert.equal(p3.body.data.services.length, 1);
    const ids = [...p1.body.data.services, ...p2.body.data.services, ...p3.body.data.services].map((s) => s._id);
    assert.equal(new Set(ids).size, 7);
    assert.equal((await list('?limit=3&page=99')).body.data.services.length, 0);
  });

  test('invalid query parameters are rejected (400)', async () => {
    for (const qs of [
      '?page=0', '?limit=0', '?limit=500', '?category=bad', '?provider=bad', '?minPrice=abc', '?maxPrice=-1',
      '?minPrice=500&maxPrice=100', '?priceType=weekly', '?sort=password', '?isAvailable=maybe',
      `?category=${plumbing._id}&category=${electrical._id}`, '?q=' + 'x'.repeat(51),
    ]) {
      assert.equal((await list(qs)).status, 400, qs);
    }
  });
});

describe('admin operations', () => {
  const alist = (qs = '') => h.request('GET', `/admin/services${qs}`, { token: admin.token });

  test('lists ALL services including inactive and hidden ones, with relations populated', async () => {
    const res = await alist('?limit=50');
    assert.equal(res.status, 200);
    assert.equal(res.body.pagination.total, 8); // 7 public + the pending provider's
    const s = res.body.data.services.find((x) => x.title === 'Pending Provider Service');
    assert.equal(s.provider.businessName, 'Gamma Pending');
    assert.equal(s.provider.verificationStatus, 'rejected');
    assert.ok(s.user.email);
    assert.equal(s.user.password, undefined);
    assert.equal(s.category.name, 'Plumbing');
  });

  test('filters by status, category, provider, price and type; searches title, description and business name', async () => {
    await h.request('PATCH', `/admin/services/${svc.cheap}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal((await alist('?isActive=false')).body.pagination.total, 1);
    assert.equal((await alist('?isActive=true')).body.pagination.total, 7);
    assert.equal((await alist(`?category=${electrical._id}`)).body.pagination.total, 2);
    assert.equal((await alist(`?provider=${profileC}`)).body.pagination.total, 1);
    assert.equal((await alist('?minPrice=5000')).body.pagination.total, 1);
    assert.equal((await alist('?priceType=hourly')).body.pagination.total, 1);
    assert.equal((await alist('?q=geyser')).body.pagination.total, 1);
    assert.equal((await alist('?q=cheap')).body.pagination.total, 1);
    assert.equal((await alist('?q=gamma')).body.pagination.total, 1); // business name
    assert.equal((await alist('?q=' + encodeURIComponent('.*'))).body.pagination.total, 0);
    assert.equal((await alist('?sort=-basePrice')).body.data.services[0].basePrice, 9000);
    assert.equal((await alist('?limit=2&page=2')).body.data.services.length, 2);
    assert.equal((await alist('?isActive=maybe')).status, 400);
    assert.equal((await alist('?provider=bad')).status, 400);
    assert.equal((await alist('?sort=averageRating')).status, 400);
    await h.request('PATCH', `/admin/services/${svc.cheap}/status`, { token: admin.token, body: { isActive: true } });
  });

  test('views a single service; handles bad and unknown ids', async () => {
    const ok = await h.request('GET', `/admin/services/${svc.leak}`, { token: admin.token });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.service.provider.businessName, 'Alpha Fixers');
    assert.equal((await h.request('GET', '/admin/services/bad', { token: admin.token })).status, 400);
    assert.equal((await h.request('GET', `/admin/services/${MISSING_ID}`, { token: admin.token })).status, 404);
  });

  test('deactivating a service hides it publicly, and the provider can see it is inactive', async () => {
    const off = await h.request('PATCH', `/admin/services/${svc.premium}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.service.isActive, false);
    assert.equal((await h.request('GET', `/services/${svc.premium}`)).status, 404);
    const own = await h.request('GET', `/providers/services/${svc.premium}`, { token: pB.token });
    assert.equal(own.body.data.service.isActive, false);
    const on = await h.request('PATCH', `/admin/services/${svc.premium}/status`, { token: admin.token, body: { isActive: true } });
    assert.equal(on.body.data.service.isActive, true);
    assert.equal((await h.request('GET', `/services/${svc.premium}`)).status, 200);
  });

  test('status validation and unknown ids', async () => {
    const url = `/admin/services/${svc.premium}/status`;
    for (const bad of [{}, { isActive: 'no' }, { isActive: 1 }]) {
      assert.equal((await h.request('PATCH', url, { token: admin.token, body: bad })).status, 400);
    }
    assert.equal((await h.request('PATCH', `/admin/services/${MISSING_ID}/status`, { token: admin.token, body: { isActive: false } })).status, 404);
    assert.equal((await h.request('PATCH', '/admin/services/bad/status', { token: admin.token, body: { isActive: false } })).status, 400);
  });

  test('admin removes an inappropriate service', async () => {
    const tmp = await create(pA, { title: 'Inappropriate Offer' });
    const id = tmp.body.data.service._id;
    assert.equal((await h.request('DELETE', `/admin/services/${id}`, { token: admin.token })).status, 200);
    assert.equal((await h.request('GET', `/admin/services/${id}`, { token: admin.token })).status, 404);
    assert.equal((await h.request('GET', `/providers/services/${id}`, { token: pA.token })).status, 404);
    assert.equal((await h.request('DELETE', `/admin/services/${id}`, { token: admin.token })).status, 404);
    assert.equal((await h.request('DELETE', '/admin/services/bad', { token: admin.token })).status, 400);
  });
});

describe('integration with Modules 2 and 3', () => {
  test('a category used by a service cannot be deleted', async () => {
    const res = await h.request('DELETE', `/admin/categories/${plumbing._id}`, { token: admin.token });
    assert.equal(res.status, 409);
  });

  test('provider cannot remove a profile category that one of their services uses', async () => {
    // provider A has services in Plumbing + Electrical
    const res = await h.request('PUT', '/providers/me', { token: pA.token, body: { categories: [String(plumbing._id)] } });
    assert.equal(res.status, 409);
    const ok = await h.request('PUT', '/providers/me', { token: pA.token, body: { categories: [String(plumbing._id), String(electrical._id), String(carpentry._id)] } });
    assert.equal(ok.status, 200);
    // now carpentry is allowed for new services
    assert.equal((await create(pA, { title: 'Wood Job', category: String(carpentry._id) })).status, 201);
  });

  test('deactivated provider accounts cannot manage services', async () => {
    await h.request('PATCH', `/admin/providers/${profileC}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal((await h.request('GET', '/providers/services', { token: pC.token })).status, 403);
    assert.equal((await create(pC, { title: 'Blocked Create' })).status, 403);
  });
});
