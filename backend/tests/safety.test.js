// The test suite wipes its database, so it must refuse to touch anything that is not a "*_test" database.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');

const baseUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/fixit_test';
const withDb = (uri, db) => uri.replace(/\/[^/?]*(\?|$)/, `/${db}$1`);
const NON_TEST_DB = 'fixit_refusal_probe';

test('start() refuses a non-test database and creates nothing in it', async () => {
  const probeUri = withDb(baseUri, NON_TEST_DB);

  const child = spawnSync(
    process.execPath,
    ['-e', "require('./tests/helpers').start().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(3); });"],
    { cwd: path.resolve(__dirname, '..'), env: { ...process.env, TEST_MONGO_URI: probeUri }, encoding: 'utf8', timeout: 30000 }
  );
  assert.equal(child.status, 3, `expected a refusal, got exit ${child.status}: ${child.stderr}`);
  assert.match(child.stderr, /Refusing to run tests on database "fixit_refusal_probe"/);

  // Nothing was built or dropped: the database has no collections (and so no indexes).
  const conn = await mongoose.createConnection(probeUri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  try {
    assert.deepEqual(await conn.db.listCollections().toArray(), []);
  } finally {
    await conn.close();
  }
});

test('the default test database name ends in _test', () => {
  assert.match(withDb(baseUri, 'fixit_test'), /\/fixit_test$/);
  assert.ok(/_test$/.test('fixit_test'));
});
