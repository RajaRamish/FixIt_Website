const { test, before, after } = require('node:test');
const assert = require('node:assert');
const h = require('./helpers');
const app = require('../src/app');

let server; let base; let mongoose;
before(async () => {
  mongoose = require('mongoose');
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await mongoose.disconnect(); });

const call = async (url, method, body, token, type = 'application/json') => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': type, ...(token && { Authorization: `Bearer ${token}` }) },
    body: type === 'application/json' ? body && JSON.stringify(body) : body,
  });
  return { status: res.status, body: await res.json() };
};

test('upload, profile photo and public service filters work end to end', async () => {
  const reg = await call('/api/v1/auth/register', 'POST', { name: 'Ali Khan', email: 'p@x.com', password: 'Passw0rd!23', role: 'provider', phone: '03001234567' });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  const { token, user } = reg.body.data;
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
  assert.strictEqual((await call('/api/v1/uploads', 'POST', png, null, 'image/png')).status, 401);
  assert.strictEqual((await call('/api/v1/uploads', 'POST', Buffer.from('not an image at all'), token, 'image/png')).status, 400);
  const up = await call('/api/v1/uploads', 'POST', png, token, 'image/png');
  assert.strictEqual(up.status, 201);
  const image = up.body.data.url;
  assert.strictEqual((await fetch(image)).status, 200);
  assert.strictEqual(await mongoose.connection.db.collection('uploads').countDocuments(), 1);
  const me = await call('/api/v1/auth/me', 'PUT', { profileImage: image }, token);
  assert.strictEqual(me.body.data.user.profileImage, image);

  const db = mongoose.connection.db;
  const cat = (await db.collection('servicecategories').insertOne({ name: 'Plumbing', slug: 'plumbing', isActive: true })).insertedId;
  const prof = await call('/api/v1/providers/profile', 'POST', { businessName: 'Ali Fixes', serviceAreas: ['G-10'], categories: [String(cat)] }, token);
  assert.strictEqual(prof.status, 201, JSON.stringify(prof.body));
  const svc = await call('/api/v1/providers/services', 'POST', { title: 'Tap repair', description: 'Fix leaking kitchen taps quickly', category: String(cat), basePrice: 1500, priceType: 'fixed', image }, token);
  assert.strictEqual(svc.status, 201, JSON.stringify(svc.body));
  const count = async (q) => (await call(`/api/v1/services${q}`, 'GET')).body.data.services.length;
  assert.strictEqual(await count(''), 0, 'hidden until the provider is verified');
  await db.collection('providerprofiles').updateOne({ user: new mongoose.Types.ObjectId(user._id || user.id) }, { $set: { verificationStatus: 'verified' } });
  assert.strictEqual(await count(''), 1);
  assert.strictEqual(await count(`?q=tap&category=${cat}&maxPrice=2000`), 1);
  assert.strictEqual(await count('?q=paint'), 0);
  assert.strictEqual(await count('?maxPrice=1000'), 0);
});
