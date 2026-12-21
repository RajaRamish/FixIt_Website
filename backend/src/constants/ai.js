// Limits and vocabularies for the AI assistant module.
const AI_LIMITS = Object.freeze({
  MESSAGE_MAX_CHARS: 1000,
  HISTORY_MAX_ITEMS: 10, // accepted in a request
  HISTORY_USED_ITEMS: 6, // actually forwarded to the model
  HISTORY_ITEM_MAX_CHARS: 1000,
  KEYWORDS_MAX: 12,
  RETRIEVAL_FETCH_LIMIT: 60, // services fetched from MongoDB before ranking
  CANDIDATES_MAX: 5, // services the model may choose from
  RECOMMENDATIONS_DEFAULT: 3,
  CATEGORIES_MAX: 50,
  BOOKINGS_CONTEXT_MAX: 5,
  SERVICE_DESCRIPTION_MAX_CHARS: 300,
  REPLY_MAX_CHARS: 1500,
  REASON_MAX_CHARS: 300,
  FOLLOW_UP_MAX_CHARS: 300,
  PROVIDER_RESPONSE_MAX_BYTES: 1024 * 1024,
});

const AI_INTENTS = Object.freeze([
  'problem_description', // customer described a problem and services were considered
  'clarification_needed', // assistant needs one more detail
  'booking_help',
  'faq',
  'out_of_scope',
  'general',
]);

const AI_ERROR_CODES = Object.freeze({
  DISABLED: 'AI_DISABLED',
  NOT_CONFIGURED: 'AI_NOT_CONFIGURED',
  RATE_LIMITED: 'AI_RATE_LIMITED',
  PROVIDER_UNAVAILABLE: 'AI_PROVIDER_UNAVAILABLE',
  PROVIDER_TIMEOUT: 'AI_PROVIDER_TIMEOUT',
  INVALID_RESPONSE: 'AI_INVALID_RESPONSE',
  RETRIEVAL_FAILED: 'AI_RETRIEVAL_FAILED',
});

module.exports = { AI_LIMITS, AI_INTENTS, AI_ERROR_CODES };
