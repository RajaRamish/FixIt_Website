// Shared helpers for the AI tests. Nothing here talks to a real AI provider: a local HTTP
// server plays the part of an OpenAI-compatible API.
const http = require('node:http');
const crypto = require('node:crypto');

// A fake key that is only ever used inside the tests, to prove it never leaks.
const FAKE_API_KEY = `test-key-${crypto.randomBytes(12).toString('hex')}`;

// Starts a mock "/v1/chat/completions" server. `handler(body, req, res)` may return
//   - a string          -> sent as the assistant message content (HTTP 200)
//   - { status, raw }   -> custom status / raw body
//   - { hang: true }    -> never answers (timeout tests)
const startMockProvider = async () => {
  const state = { requests: [], handler: () => JSON.stringify({ reply: 'ok', recommendedServices: [] }) };

  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(data); } catch (e) { /* ignore */ }
      state.requests.push({ url: req.url, headers: req.headers, body });
      const result = state.handler(body, req);
      if (result && result.hang) return; // never respond
      if (result && typeof result === 'object') {
        res.writeHead(result.status || 200, { 'Content-Type': 'application/json' });
        return res.end(result.raw !== undefined ? result.raw : '');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: result }, finish_reason: 'stop' }] }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;

  return {
    baseUrl,
    requests: state.requests,
    setHandler: (fn) => { state.handler = fn; },
    reset: () => { state.requests.length = 0; },
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
};

// Environment for an app instance. MUST run before anything from src/ is required.
const prepareEnv = (overrides = {}) => {
  process.env.NODE_ENV = 'test';
  process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/fixit_test';
  process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('base64url');
  process.env.BCRYPT_ROUNDS = '10';
  process.env.RATE_LIMIT_MAX = '100000';
  process.env.AUTH_RATE_LIMIT_MAX = '1000';
  process.env.REGISTER_RATE_LIMIT_MAX = '1000';
  const aiDefaults = {
    AI_ENABLED: 'true',
    AI_PROVIDER: 'openai-compatible',
    AI_API_KEY: FAKE_API_KEY,
    AI_BASE_URL: '',
    AI_MODEL: 'mock-model',
    AI_TIMEOUT_MS: '5000',
    AI_MAX_TOKENS: '1000',
    AI_RATE_LIMIT_WINDOW_MS: '60000',
    AI_RATE_LIMIT_MAX: '1000',
    AI_JSON_MODE: 'false',
  };
  Object.entries({ ...aiDefaults, ...overrides }).forEach(([key, value]) => {
    // "" (not delete): dotenv never overrides a variable that already exists, so a real key in a
    // developer's own .env can never leak into a test that wants the variable unset.
    process.env[key] = value === undefined ? '' : value;
  });
};

const completion = (obj) => JSON.stringify(obj);

// Captures console.error/warn/log output so tests can prove nothing sensitive is logged.
const captureConsole = () => {
  const lines = [];
  const original = { log: console.log, error: console.error, warn: console.warn };
  ['log', 'error', 'warn'].forEach((name) => {
    console[name] = (...args) => lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  });
  return { lines, restore: () => Object.assign(console, original) };
};

module.exports = { FAKE_API_KEY, startMockProvider, prepareEnv, completion, captureConsole };
