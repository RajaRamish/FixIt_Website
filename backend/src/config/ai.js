// AI assistant configuration. Pure function (no side effects) so it can be unit-tested with any
// environment object. src/config/env.js calls it once at startup and reports its errors the
// same way as every other variable.
const SUPPORTED_PROVIDERS = Object.freeze(['openai-compatible']);

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const buildAiConfig = (source = process.env, { isProduction = false } = {}) => {
  const errors = [];

  const readString = (name) => {
    const value = String(source[name] || '').trim();
    // Untouched placeholders ("YOUR_SECRET_KEY") count as "not set".
    return value && !/^YOUR_/i.test(value) ? value : '';
  };

  const readBool = (name, fallback) => {
    const raw = String(source[name] || '').trim().toLowerCase();
    if (!raw) return fallback;
    if (['true', '1', 'yes'].includes(raw)) return true;
    if (['false', '0', 'no'].includes(raw)) return false;
    errors.push(`${name} must be true or false`);
    return fallback;
  };

  const readInt = (name, { fallback, min, max }) => {
    const raw = String(source[name] || '').trim();
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${name} must be an integer between ${min} and ${max}`);
      return fallback;
    }
    return value;
  };

  const enabled = readBool('AI_ENABLED', false);

  const provider = readString('AI_PROVIDER') || 'openai-compatible';
  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    errors.push(`AI_PROVIDER must be one of: ${SUPPORTED_PROVIDERS.join(', ')}`);
  }

  const apiKey = readString('AI_API_KEY');
  const model = readString('AI_MODEL');

  let baseUrl = readString('AI_BASE_URL');
  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol');
      if (parsed.username || parsed.password) throw new Error('credentials in URL');
      if (isProduction && parsed.protocol !== 'https:' && !LOOPBACK_HOSTS.has(parsed.hostname)) {
        errors.push('AI_BASE_URL must use https in production');
      }
      baseUrl = baseUrl.replace(/\/+$/, '');
    } catch (error) {
      errors.push('AI_BASE_URL must be a valid http(s) URL without embedded credentials');
      baseUrl = '';
    }
  }

  const missing = [];
  if (!apiKey) missing.push('AI_API_KEY');
  if (!baseUrl) missing.push('AI_BASE_URL');
  if (!model) missing.push('AI_MODEL');

  const config = {
    enabled,
    provider,
    baseUrl,
    model,
    timeoutMs: readInt('AI_TIMEOUT_MS', { fallback: 30000, min: 100, max: 120000 }),
    maxTokens: readInt('AI_MAX_TOKENS', { fallback: 1000, min: 50, max: 8000 }),
    rateLimitWindowMs: readInt('AI_RATE_LIMIT_WINDOW_MS', { fallback: 60000, min: 1000, max: 86400000 }),
    rateLimitMax: readInt('AI_RATE_LIMIT_MAX', { fallback: 10, min: 1, max: 10000 }),
    // Ask the provider for JSON mode. Off by default: not every OpenAI-compatible server supports it.
    jsonMode: readBool('AI_JSON_MODE', false),
    configured: enabled && missing.length === 0,
    missing: Object.freeze(missing),
  };

  // The key is readable by the provider adapter, but never enumerable: it does not show up in
  // JSON.stringify(), console.log(), util.inspect() or object spreads.
  Object.defineProperty(config, 'apiKey', { value: apiKey, enumerable: false });

  return { config: Object.freeze(config), errors };
};

module.exports = { buildAiConfig, SUPPORTED_PROVIDERS };
