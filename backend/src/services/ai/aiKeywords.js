const { AI_LIMITS } = require('../../constants/ai');
const escapeRegex = require('../../utils/escapeRegex');
const { cleanText } = require('./aiSanitizer');

// Words that carry no information about WHICH service is needed, plus platform words
// ("booking", "cancel", ...) so that FAQ questions do not retrieve random services.
const STOPWORDS = new Set((
  'a an the and or but if then so to of in on at by for with from into over under about as is are was were be been being ' +
  'am do does did done have has had having i me my mine we our you your it its this that these those there here ' +
  'not no yes can could should would will shall may might must please pls hi hello hey thanks thank ' +
  'need needs want wants looking look find get got give tell show help someone somebody anyone something anything ' +
  'issue issues problem problems trouble properly proper working work works stopped stop broken fix fixed repair repaired ' +
  'service services provider providers customer customers what which who when where why how much many any some very really ' +
  'just also too more most less than now today tomorrow soon asap urgent urgently kitchen bathroom house home room ' +
  'booking bookings book booked cancel cancelled canceled cancellation policy policies review reviews rating ratings ' +
  'status price prices cost costs available availability platform app fixit'
).split(/\s+/));

const SHORT_ALLOWED = new Set(['ac', 'tv', 'ups', 'car', 'tap', 'fan', 'tyre', 'tire']);

// Retrieval hints only (they help find real rows; they never produce an answer by themselves).
// English plus a few Roman-Urdu words. Matching always happens against real database text.
const SYNONYM_GROUPS = [
  { triggers: ['tap', 'faucet', 'leak', 'pipe', 'drain', 'drainage', 'sink', 'toilet', 'flush', 'geyser', 'basin', 'shower', 'plumb', 'nal', 'paani', 'pani', 'water'], adds: ['plumbing', 'plumber', 'pipe', 'leak'] },
  { triggers: ['electric', 'electrical', 'wiring', 'wire', 'switch', 'socket', 'fuse', 'breaker', 'spark', 'sparking', 'circuit', 'voltage', 'bulb', 'bijli', 'light'], adds: ['electrical', 'electrician', 'wiring'] },
  { triggers: ['ac', 'aircon', 'conditioner', 'cooling', 'cool', 'compressor', 'split'], adds: ['ac', 'air condition', 'cooling'] },
  { triggers: ['washing', 'washer', 'fridge', 'refrigerator', 'freezer', 'oven', 'microwave', 'dryer', 'dishwasher', 'appliance'], adds: ['appliance'] },
  { triggers: ['door', 'window', 'cupboard', 'wardrobe', 'furniture', 'wood', 'wooden', 'table', 'chair', 'drawer', 'hinge', 'carpenter', 'carpentry'], adds: ['carpentry', 'furniture', 'woodwork'] },
  { triggers: ['car', 'engine', 'brake', 'battery', 'tyre', 'tire', 'gari', 'gaari'], adds: ['car', 'mechanic'] },
  { triggers: ['bike', 'motorcycle', 'motorbike'], adds: ['bike', 'motorbike'] },
  { triggers: ['breakdown', 'tow', 'towing', 'roadside', 'highway', 'puncture'], adds: ['roadside', 'breakdown'] },
];

const stem = (word) => {
  for (const suffix of ['ing', 'ies', 'es', 'ed', 's']) {
    if (word.length - suffix.length >= 3 && word.endsWith(suffix)) return word.slice(0, -suffix.length);
  }
  return word;
};

// Returns up to KEYWORDS_MAX distinct lower-case search terms (stems) for the given texts.
const extractKeywords = (texts) => {
  const found = new Set();
  const add = (term) => {
    if (found.size < AI_LIMITS.KEYWORDS_MAX) found.add(term);
  };

  const words = cleanText((Array.isArray(texts) ? texts : [texts]).join(' '))
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  const significant = [];
  for (const word of words) {
    if (STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
    if (word.length < 3 && !SHORT_ALLOWED.has(word)) continue;
    significant.push(word);
  }

  significant.forEach((word) => add(stem(word)));

  for (const group of SYNONYM_GROUPS) {
    if (significant.some((word) => group.triggers.includes(word) || group.triggers.includes(stem(word)))) {
      group.adds.forEach((term) => add(term));
    }
  }
  return [...found];
};

// One word-prefix regex per keyword ("leak" matches "leaks"/"leakage"; short words must match
// whole). Used identically in MongoDB ($regex, PCRE) and in JavaScript scoring. Terms are
// escaped and capped in number and length, so there is no way to build a pathological pattern.
const termPattern = (term) => {
  const safe = escapeRegex(term.slice(0, 30));
  // Short terms must match a whole word (optionally plural) so "ac" never matches inside "replace".
  return term.length <= 3 ? `\\b${safe}(?:e?s)?\\b` : `\\b${safe}`;
};

const buildMatchSource = (keywords) => keywords.map(termPattern).join('|');

const countMatches = (text, keywords) => {
  if (!text || keywords.length === 0) return 0;
  const value = String(text).toLowerCase();
  return keywords.filter((term) => new RegExp(termPattern(term), 'i').test(value)).length;
};

module.exports = { extractKeywords, buildMatchSource, countMatches, termPattern };
