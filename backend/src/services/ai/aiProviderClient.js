// Provider adapter. This is the ONLY file that knows how to talk to an AI vendor.
// It speaks the OpenAI-compatible "chat completions" protocol over Node's built-in fetch
// (no extra dependency). To add another vendor, add an adapter to PROVIDERS below.
//
// It never logs request bodies, response bodies, headers or the API key.
const env = require('../../config/env');
const { AI_LIMITS, AI_ERROR_CODES } = require('../../constants/ai');
const AiError = require('./aiErrors');

const unavailable = () =>
  new AiError(503, AI_ERROR_CODES.PROVIDER_UNAVAILABLE, 'The AI assistant is temporarily unavailable. Please try again later');
const timedOut = () =>
  new AiError(504, AI_ERROR_CODES.PROVIDER_TIMEOUT, 'The AI assistant took too long to respond. Please try again');
const badResponse = () =>
  new AiError(502, AI_ERROR_CODES.INVALID_RESPONSE, 'The assistant returned an unusable response. Please try again');

const completionsUrl = (baseUrl) =>
  /\/chat\/completions$/.test(baseUrl) ? baseUrl : `${baseUrl}/chat/completions`;

// Reads the body with a hard size cap so a misbehaving provider cannot exhaust memory.
const readCapped = async (response) => {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > AI_LIMITS.PROVIDER_RESPONSE_MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw badResponse();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
};

const openAiCompatible = {
  // messages: [{ role: 'system' | 'user' | 'assistant', content: string }]
  // returns the assistant's text content (a string); throws AiError otherwise.
  async complete(messages, config) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);

    const body = {
      model: config.model,
      messages,
      max_tokens: config.maxTokens,
      temperature: 0.2,
      stream: false,
    };
    if (config.jsonMode) body.response_format = { type: 'json_object' };

    let response;
    try {
      response = await fetch(completionsUrl(config.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error', // never forward the key to a redirect target
      });

      if (!response.ok) {
        // Status only. The body can echo the prompt, so it is neither logged nor returned.
        console.error(`AI provider responded with HTTP ${response.status}`);
        await response.body?.cancel().catch(() => {});
        throw unavailable();
      }

      const text = await readCapped(response);
      let json;
      try {
        json = JSON.parse(text);
      } catch (error) {
        throw badResponse();
      }

      const choice = json && Array.isArray(json.choices) ? json.choices[0] : undefined;
      const content = choice && choice.message ? choice.message.content : undefined;
      if (typeof content !== 'string' || !content.trim() || choice.finish_reason === 'length') throw badResponse();
      return content;
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (error && (error.name === 'AbortError' || error.name === 'TimeoutError' || controller.signal.aborted)) throw timedOut();
      console.error(`AI provider request failed (${error && error.name ? error.name : 'Error'})`);
      throw unavailable();
    } finally {
      clearTimeout(timer);
    }
  },
};

const PROVIDERS = Object.freeze({ 'openai-compatible': openAiCompatible });

const complete = async (messages, config = env.ai) => {
  const adapter = PROVIDERS[config.provider];
  if (!adapter) throw unavailable();
  return adapter.complete(messages, config);
};

module.exports = { complete, completionsUrl };
