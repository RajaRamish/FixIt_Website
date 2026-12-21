// Orchestrates one assistant turn:
//   sanitise input -> retrieve verified data -> build prompt -> call provider
//   -> validate output -> attach verified records -> respond.
const env = require('../../config/env');
const { AI_LIMITS, AI_ERROR_CODES } = require('../../constants/ai');
const AiError = require('./aiErrors');
const { prepareUserText } = require('./aiSanitizer');
const { extractKeywords } = require('./aiKeywords');
const retrieval = require('./aiRetrievalService');
const { getPlatformFacts, getBookingNextStep } = require('./aiPlatformFacts');
const { buildMessages } = require('./aiPromptBuilder');
const { validateModelOutput } = require('./aiResponseValidator');
const providerClient = require('./aiProviderClient');

const BOOKING_STATUS_QUESTION = /\b(?:my\s+(?:bookings?|appointments?|orders?|requests?)|booking\s+status|status\s+of\s+(?:my|the))\b/i;

const DISCLAIMER =
  'AI-generated text can be wrong. Service details, prices and ratings come from FixIt records; nothing is booked until you confirm it yourself.';

const NO_MATCH_MESSAGE =
  'I could not find an available service that matches that description. You can browse the service categories, or describe the problem in a different way.';

const assertAvailable = (config = env.ai) => {
  if (!config.enabled) {
    throw new AiError(503, AI_ERROR_CODES.DISABLED, 'The AI assistant is currently turned off');
  }
  if (!config.configured) {
    throw new AiError(503, AI_ERROR_CODES.NOT_CONFIGURED, 'The AI assistant is not available right now');
  }
};

const getStatus = (config = env.ai) => ({
  enabled: config.enabled,
  configured: config.configured,
  available: config.enabled && config.configured,
  limits: {
    messageMaxChars: AI_LIMITS.MESSAGE_MAX_CHARS,
    historyMaxItems: AI_LIMITS.HISTORY_MAX_ITEMS,
    requestsPerWindow: config.rateLimitMax,
    windowMs: config.rateLimitWindowMs,
  },
  capabilities: {
    recommendations: true,
    bookingAssistance: true, // guidance only: the assistant never changes bookings
    faq: true,
    performsBookingActions: false,
  },
});

const recentCustomerTexts = (message, history) => [
  ...history.filter((turn) => turn.role === 'user').slice(-3).map((turn) => turn.content),
  message,
];

// mode "recommendations" returns the empty-result message without calling the provider when
// nothing real could be recommended; "chat" still lets the model answer FAQ / booking questions.
const run = async ({ user, message, history = [], mode = 'chat', limit = AI_LIMITS.RECOMMENDATIONS_DEFAULT }) => {
  assertAvailable();
  const maxRecommendations = Math.min(Math.max(limit, 1), AI_LIMITS.CANDIDATES_MAX);

  const customerTexts = recentCustomerTexts(message, history);
  const keywords = extractKeywords(customerTexts);

  const wantsBookings = BOOKING_STATUS_QUESTION.test(message);
  const [categories, customerBookings] = await Promise.all([
    retrieval.getActiveCategories(),
    wantsBookings ? retrieval.getCustomerBookings(user._id) : Promise.resolve(undefined),
  ]);
  const matchedCategories = retrieval.matchCategories(categories, keywords);
  const candidates = await retrieval.findCandidateServices(keywords, matchedCategories);

  const grounding = {
    source: 'database',
    candidateCount: candidates.length,
    matchedCategories: matchedCategories.map((c) => ({ id: c.id, name: c.name })),
  };

  if (mode === 'recommendations' && candidates.length === 0) {
    return {
      aiGenerated: false,
      reply: NO_MATCH_MESSAGE,
      intent: 'problem_description',
      followUpQuestion: null,
      recommendations: [],
      grounding,
      disclaimer: DISCLAIMER,
    };
  }

  const messages = buildMessages({
    message,
    history,
    categories,
    candidates,
    platformFacts: getPlatformFacts(),
    customerBookings,
    maxRecommendations,
  });

  const raw = await providerClient.complete(messages);

  const parsed = validateModelOutput(raw, {
    candidates,
    customerTexts: customerTexts.map((text) => prepareUserText(text, AI_LIMITS.MESSAGE_MAX_CHARS)),
    maxRecommendations,
    apiKey: env.ai.apiKey,
  });

  const byId = new Map(candidates.map((service) => [service.id, service]));
  const recommendations = parsed.recommendations.map(({ serviceId, reason }) => ({
    service: byId.get(serviceId), // verified database fields only
    aiExplanation: reason, // model-written, kept apart from the verified fields
  }));

  const response = {
    aiGenerated: true,
    reply: parsed.reply,
    intent: parsed.intent,
    followUpQuestion: parsed.followUpQuestion,
    recommendations,
    grounding,
    disclaimer: DISCLAIMER,
  };
  if (recommendations.length > 0 || parsed.intent === 'booking_help') {
    response.bookingNextStep = getBookingNextStep();
  }
  return response;
};

const chat = ({ user, message, history }) => run({ user, message, history, mode: 'chat' });
const recommend = ({ user, problem, limit }) => run({ user, message: problem, history: [], mode: 'recommendations', limit });

module.exports = { chat, recommend, getStatus, assertAvailable, NO_MATCH_MESSAGE };
