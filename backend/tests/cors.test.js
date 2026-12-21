// Browser CORS preflight for the booking endpoint (needs the Idempotency-Key header).
// The allowed origin is fixed here so the test never depends on a developer's local .env.
process.env.CLIENT_URL = 'http://localhost:5173,https://fixit.example';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const ALLOWED_ORIGIN = 'http://localhost:5173';

const preflight = (path, { origin = ALLOWED_ORIGIN, method = 'POST', headers = 'authorization,content-type,idempotency-key' } = {}) => {
  const requestHeaders = { 'Access-Control-Request-Method': method };
  if (origin) requestHeaders.Origin = origin;
  if (headers) requestHeaders['Access-Control-Request-Headers'] = headers;
  return fetch(`${h.apiUrl()}${path}`, { method: 'OPTIONS', headers: requestHeaders });
};
const listOf = (value) => String(value || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);

before(h.start);
after(h.stop);

test('preflight for POST /bookings allows authorization, content-type and idempotency-key', async () => {
  const res = await preflight('/bookings');
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  assert.ok(listOf(res.headers.get('access-control-allow-methods')).includes('post'));
  const allowed = listOf(res.headers.get('access-control-allow-headers'));
  for (const header of ['authorization', 'content-type', 'idempotency-key']) {
    assert.ok(allowed.includes(header), `"${header}" missing from Access-Control-Allow-Headers: ${allowed.join(', ')}`);
  }
  assert.equal(res.headers.get('access-control-allow-credentials'), null); // JWT in header, no cookies
});

test('a second configured origin is also allowed', async () => {
  const res = await preflight('/bookings', { origin: 'https://fixit.example' });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://fixit.example');
});

test('the origin policy is not weakened: unknown origins are refused', async () => {
  for (const origin of ['https://evil.example', 'http://localhost:5174', 'http://localhost:5173.evil.example', 'null']) {
    const res = await preflight('/bookings', { origin });
    assert.equal(res.status, 403, origin);
    assert.equal(res.headers.get('access-control-allow-origin'), null, origin);
    assert.equal(res.headers.get('access-control-allow-headers'), null, origin);
  }
});

test('the header allow-list is explicit: no wildcard, no arbitrary headers', async () => {
  const res = await preflight('/bookings', { headers: 'authorization,x-evil-header' });
  const allowed = listOf(res.headers.get('access-control-allow-headers'));
  assert.ok(!allowed.includes('*'));
  assert.ok(!allowed.includes('x-evil-header'));
  assert.deepEqual([...allowed].sort(), ['authorization', 'content-type', 'idempotency-key']);
  assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
});

test('an actual cross-origin POST /bookings with the header reaches the API (auth still enforced)', async () => {
  const res = await fetch(`${h.apiUrl()}/bookings`, {
    method: 'POST',
    headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json', 'Idempotency-Key': 'cors-test-key-0001' },
    body: '{}',
  });
  assert.equal(res.status, 401); // not a CORS failure
  assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
});
