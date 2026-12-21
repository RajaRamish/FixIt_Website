// AI rate limiting (per authenticated user). No database needed.
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { startMockProvider, prepareEnv, completion } = require('./aiTestSupport');

let provider; let server; let baseUrl; let signToken; let harness; let db;

before(async () => {
  provider = await startMockProvider();
  provider.setHandler(() => completion({ reply: 'Happy to help with that.', recommendedServices: [] }));
  prepareEnv({ AI_BASE_URL: provider.baseUrl, AI_RATE_LIMIT_MAX: '3', AI_RATE_LIMIT_WINDOW_MS: '60000' });
  harness = require('./aiHttpHarness');
  db = harness.newDb();
  harness.installStubs(db);
  const app = require('../src/app');
  ({ signToken } = require('../src/utils/token'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
  await provider.close();
});

const addUser = (id) => {
  const user = harness.makeUser('customer', id);
  db.users[id] = user;
  return { Authorization: `Bearer ${signToken(id)}` };
};
const chat = (headers, body = { message: 'hello there' }) =>
  fetch(`${baseUrl}/ai/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('the 4th request inside the window is refused with 429 AI_RATE_LIMITED, and the provider is not called', async () => {
  const a = addUser('64b7f0f0f0f0f0f0f0f0f0a1');
  for (let i = 0; i < 3; i += 1) assert.equal((await chat(a)).status, 200);
  const blocked = await chat(a);
  assert.equal(blocked.status, 429);
  const json = await blocked.json();
  assert.equal(json.success, false);
  assert.equal(json.code, 'AI_RATE_LIMITED');
  assert.ok(blocked.headers.get('ratelimit') || blocked.headers.get('retry-after'), 'standard rate-limit headers are sent');
  assert.equal(provider.requests.length, 3);
});

test('the limit is per user: another customer is unaffected, and invalid requests count too', async () => {
  const b = addUser('64b7f0f0f0f0f0f0f0f0f0b2');
  assert.equal((await chat(b, { message: '' })).status, 400);
  assert.equal((await chat(b, { message: '' })).status, 400);
  assert.equal((await chat(b, { message: '' })).status, 400);
  assert.equal((await chat(b, { message: 'valid now' })).status, 429);
  const c = addUser('64b7f0f0f0f0f0f0f0f0f0c3');
  assert.equal((await chat(c)).status, 200);
});

test('the status endpoint and the rest of the API are not affected by the AI limiter', async () => {
  for (let i = 0; i < 6; i += 1) assert.equal((await fetch(`${baseUrl}/ai/status`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
});
