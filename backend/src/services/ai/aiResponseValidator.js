// Validates what the model returned BEFORE anything reaches the customer.
// Anything structurally wrong, leaking, or claiming an action -> AI_INVALID_RESPONSE (502).
// Recommendations that point at a service we did not retrieve are dropped, never trusted.
const { AI_LIMITS, AI_INTENTS, AI_ERROR_CODES } = require('../../constants/ai');
const AiError = require('./aiErrors');
const { stripMarkup } = require('./aiSanitizer');
const { PROMPT_CANARY } = require('./aiPromptBuilder');

const OBJECT_ID = /\b[a-f0-9]{24}\b/gi;
const CURRENCY_AMOUNT = /(?:\b(?:rs|pkr|usd)\.?|rupees?|\$|₨)\s*([0-9][0-9,]*(?:\.[0-9]+)?)|([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:\b(?:rs|pkr|usd)\b\.?|rupees?)/gi;
// The assistant has no booking tools, so any claim of having acted (or of being about to act)
// is false by definition. Two patterns: "I have booked ..." and "I will book ...".
const ACTION_DONE = /\b(?:i|we)(?:'ve|\s+have|\s+had)?\s+(?:just\s+|now\s+|already\s+)?(?:booked|created|placed|scheduled|confirmed|cancel+ed|accepted|rejected|rescheduled|modified|made\s+(?:the|a|your)\s+booking)\b/i;
const ACTION_PLANNED = /\b(?:i'll|i\s+will|let\s+me|i\s+am\s+going\s+to|i'm\s+going\s+to)\s+(?:just\s+|now\s+)?(?:book|schedule|cancel|place|create|reschedule|accept|reject)\b/i;

const invalid = () =>
  new AiError(502, AI_ERROR_CODES.INVALID_RESPONSE, 'The assistant returned an unusable response. Please try again');

const parseJsonObject = (raw) => {
  if (typeof raw !== 'string' || !raw.trim()) throw invalid();
  let text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const attempts = [text];
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first > 0 || (first === 0 && last < text.length - 1)) attempts.push(text.slice(first, last + 1));
  for (const attempt of attempts) {
    try {
      const value = JSON.parse(attempt);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch (error) {
      // try the next candidate
    }
  }
  throw invalid();
};

const numbersIn = (texts) => {
  const found = new Set();
  texts.forEach((text) => (String(text).match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach((n) => found.add(Number(n.replace(/,/g, '')))));
  return found;
};

// Returns { intent, reply, followUpQuestion, recommendations: [{ serviceId, reason }], droppedRecommendations }
const validateModelOutput = (raw, { candidates, customerTexts = [], maxRecommendations, apiKey }) => {
  const data = parseJsonObject(raw);

  // ---- reply
  if (typeof data.reply !== 'string') throw invalid();
  const reply = stripMarkup(data.reply);
  if (!reply || reply.length > AI_LIMITS.REPLY_MAX_CHARS) throw invalid();

  // ---- intent
  let intent = 'general';
  if (data.intent !== undefined && data.intent !== null) {
    if (typeof data.intent !== 'string' || !AI_INTENTS.includes(data.intent)) throw invalid();
    intent = data.intent;
  }

  // ---- follow-up question
  let followUpQuestion = null;
  if (data.followUpQuestion !== undefined && data.followUpQuestion !== null) {
    if (typeof data.followUpQuestion !== 'string') throw invalid();
    followUpQuestion = stripMarkup(data.followUpQuestion) || null;
    if (followUpQuestion && followUpQuestion.length > AI_LIMITS.FOLLOW_UP_MAX_CHARS) throw invalid();
  }

  // ---- recommendations
  const rawRecommendations = data.recommendedServices === undefined || data.recommendedServices === null ? [] : data.recommendedServices;
  if (!Array.isArray(rawRecommendations) || rawRecommendations.length > AI_LIMITS.CANDIDATES_MAX) throw invalid();

  const candidateIds = new Set(candidates.map((c) => c.id));
  const recommendations = [];
  const seen = new Set();
  let dropped = 0;
  for (const item of rawRecommendations) {
    if (!item || typeof item !== 'object' || typeof item.serviceId !== 'string') throw invalid();
    const reason = typeof item.reason === 'string' ? stripMarkup(item.reason) : '';
    if (item.reason !== undefined && typeof item.reason !== 'string') throw invalid();
    if (reason.length > AI_LIMITS.REASON_MAX_CHARS) throw invalid();
    const serviceId = item.serviceId.trim();
    if (!candidateIds.has(serviceId) || seen.has(serviceId)) {
      dropped += 1; // hallucinated, ineligible or duplicate: never forwarded
      continue;
    }
    seen.add(serviceId);
    if (recommendations.length < maxRecommendations) recommendations.push({ serviceId, reason });
  }

  // ---- grounding / safety checks on all free text the customer will read
  const freeText = [reply, followUpQuestion || '', ...recommendations.map((r) => r.reason)].join('\n');

  // Any 24-hex id mentioned in prose must be a retrieved service id (no invented ids).
  const mentionedIds = freeText.match(OBJECT_ID) || [];
  if (mentionedIds.some((id) => !candidateIds.has(id.toLowerCase()))) throw invalid();

  // Any money amount must come from a retrieved service or from the customer's own words.
  const allowedAmounts = numbersIn([...customerTexts, ...candidates.map((c) => String(c.price.amount))]);
  for (const match of freeText.matchAll(CURRENCY_AMOUNT)) {
    const amount = Number((match[1] || match[2]).replace(/,/g, ''));
    if (!allowedAmounts.has(amount)) throw invalid();
  }

  // Prompt-leak and secret-leak detection.
  if (freeText.includes(PROMPT_CANARY)) throw invalid();
  if (apiKey && apiKey.length >= 8 && freeText.includes(apiKey)) throw invalid();

  // The assistant cannot act on bookings, so it must never claim to have.
  if (ACTION_DONE.test(freeText) || ACTION_PLANNED.test(freeText)) throw invalid();

  return { intent, reply, followUpQuestion, recommendations, droppedRecommendations: dropped };
};

module.exports = { validateModelOutput, parseJsonObject };
