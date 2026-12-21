// AI turned off: the AI endpoints answer 503, everything else keeps working. No database needed.
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { prepareEnv } = require('./aiTestSupport');

let server; let baseUrl; let signToken; let harness; let db;

before(async () => {
  prepareEnv({ AI_ENABLED: 'false', AI_API_KEY: undefined, AI_BASE_URL: undefined, AI_MODEL: undefined });
  harness = require('./aiHttpHarness');
  db = harness.newDb();
  harness.installStubs(db);
  db.users['64b7f0f0f0f0f0f0f0f0f0a1'] = harness.makeUser('customer');
  const app = require('../src/app');
  ({ signToken } = require('../src/utils/token'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
});

const auth = () => ({ Authorization: `Bearer ${signToken('64b7f0f0f0f0f0f0f0f0f0a1')}` });

test('status reports disabled', async () => {
  const res = await fetch(`${baseUrl}/ai/status`);
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.data.enabled, false);
  assert.equal(json.data.available, false);
});

test('chat and recommendations answer 503 AI_DISABLED (after authentication)', async () => {
  for (const [path, body] of [['/ai/chat', { message: 'hi' }], ['/ai/recommendations', { problem: 'leak' }]]) {
    const res = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(body) });
    const json = await res.json();
    assert.equal(res.status, 503);
    assert.equal(json.code, 'AI_DISABLED');
    assert.equal(json.success, false);
  }
  const anon = await fetch(`${baseUrl}/ai/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'hi' }) });
  assert.equal(anon.status, 401); // anonymous callers learn nothing about AI configuration
});

test('the normal marketplace keeps working with AI disabled', async () => {
  assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/bookings/my`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/nope`)).status, 404);
});
