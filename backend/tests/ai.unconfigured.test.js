// AI enabled but configuration incomplete: clear 503, no crash, nothing leaked. No database needed.
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { prepareEnv, captureConsole } = require('./aiTestSupport');

let server; let baseUrl; let signToken; let harness; let db;

before(async () => {
  prepareEnv({ AI_ENABLED: 'true', AI_API_KEY: undefined, AI_BASE_URL: 'https://api.example.test/v1', AI_MODEL: 'YOUR_MODEL_NAME' });
  harness = require('./aiHttpHarness');
  db = harness.newDb();
  harness.installStubs(db);
  db.users['64b7f0f0f0f0f0f0f0f0f0a1'] = harness.makeUser('customer');
  const app = require('../src/app'); // must not crash at startup
  ({ signToken } = require('../src/utils/token'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
});

test('status: enabled but not configured and not available (no variable names or values exposed)', async () => {
  const res = await fetch(`${baseUrl}/ai/status`);
  const text = await res.text();
  const json = JSON.parse(text);
  assert.equal(json.data.enabled, true);
  assert.equal(json.data.configured, false);
  assert.equal(json.data.available, false);
  assert.ok(!/AI_API_KEY|AI_MODEL|api\.example\.test/.test(text));
});

test('chat answers 503 AI_NOT_CONFIGURED', async () => {
  const res = await fetch(`${baseUrl}/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signToken('64b7f0f0f0f0f0f0f0f0f0a1')}` },
    body: JSON.stringify({ message: 'My tap is leaking' }),
  });
  const json = await res.json();
  assert.equal(res.status, 503);
  assert.equal(json.code, 'AI_NOT_CONFIGURED');
  assert.ok(!/AI_API_KEY|AI_MODEL|api\.example\.test/.test(JSON.stringify(json)));
});

test('the marketplace keeps working', async () => {
  assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
});
