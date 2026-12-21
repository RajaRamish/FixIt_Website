# AI Assistant Module

The FixIt Assistant helps **customers** describe a home-service problem, find *real* matching services,
understand the booking process and get answers about the platform. It is an isolated module: all of its
code lives in `src/services/ai/` plus one route file, one controller, one validator file and two small
middleware files. Nothing in Modules 1-8 changes behaviour.

> The assistant **never** creates, accepts, rejects, cancels or modifies a booking. It has no write access
> and no tools. The customer performs every booking action through the existing `POST /api/v1/bookings` API.

## Architecture

```mermaid
flowchart LR
  FE[Frontend] -->|Bearer token| R[aiRoutes]
  R --> A[protect + customer role]
  A --> G[requireAiAvailable]
  G --> L[per-user rate limiter]
  L --> V[validators + forbidFields]
  V --> C[aiController]
  C --> S[aiService]
  S --> K[aiKeywords]
  S --> RT[aiRetrievalService]
  RT -->|public visibility pipeline| DB[(MongoDB)]
  S --> PF[aiPlatformFacts<br/>from booking/review constants]
  S --> PB[aiPromptBuilder]
  PB --> PC[aiProviderClient<br/>OpenAI-compatible adapter]
  PC -->|HTTPS, timeout| AI[(AI provider)]
  PC --> RV[aiResponseValidator]
  RV --> S
  S -->|verified DB records + AI explanation| FE
```

| File | Responsibility |
|---|---|
| `src/config/ai.js` | Reads/validates `AI_*` variables (pure function). The API key is a non-enumerable property. |
| `src/config/env.js` | Calls it once and exposes `env.ai` (small, additive change). |
| `src/constants/ai.js` | Limits, intents, error codes. |
| `src/routes/aiRoutes.js`, `controllers/aiController.js`, `validators/aiValidators.js` | HTTP layer, same conventions as other modules. |
| `src/middleware/aiGuards.js`, `aiRateLimiter.js` | 503 when disabled/unconfigured; per-user rate limit. |
| `services/ai/aiService.js` | Orchestrates one turn. |
| `services/ai/aiKeywords.js` | Extracts search terms from natural language (retrieval hints only). |
| `services/ai/aiRetrievalService.js` | The only MongoDB access: active categories, eligible services, caller's own bookings. |
| `services/ai/aiPlatformFacts.js` | Policy facts built from the real constants used by the booking/review code. |
| `services/ai/aiPromptBuilder.js` | Static system prompt + data-only user message. |
| `services/ai/aiProviderClient.js` | The only vendor-specific code (OpenAI-compatible `chat/completions` via built-in `fetch`). |
| `services/ai/aiResponseValidator.js` | Validates model output before anything is returned. |
| `services/ai/aiSanitizer.js` | Cleans text, redacts e-mails / long numbers. |
| `services/ai/aiErrors.js` | `AiError` = `ApiError` + machine-readable `code`. |

Small additive changes to existing files: `config/env.js` (adds `env.ai`), `middleware/errorHandler.js`
(copies an optional `code` into the error body; other errors are unchanged), `services/serviceService.js`
(exports `publicPipeline` and `PUBLIC_SHAPE` so the AI uses the *same* visibility rules as the public API),
`routes/index.js` (mounts `/ai`).

## Data flow (one chat turn)

1. **Auth & guards** - valid token, role `customer`, AI enabled and configured, per-user rate limit, body validation.
2. **Sanitise** - control/bidi characters and `<` `>` removed; e-mail addresses and long digit sequences replaced by placeholders.
3. **Keywords** - from the last up-to-3 customer turns plus the new message (so "It turns on but does not cool" still knows it is about the AC).
4. **Retrieve (MongoDB, read-only)**
   - active categories (name/description),
   - candidate services via `publicPipeline` + `provider.isAvailable = true`, ranked in code (title x3, category x2, description x1, then rating); at most 5 go to the model,
   - only if the message asks about "my booking(s)/status": the caller's own last 5 bookings (service title, status, date, time).
5. **Prompt** - one static system message and one user message that contains only JSON data blocks (`verified_context`, `conversation_history`, `customer_message`).
6. **Provider call** - timeout, size cap, no redirects.
7. **Validate** - JSON shape, enums, lengths; every recommended `serviceId` must be one of the retrieved candidates; no invented ids, prices, booking-action claims, prompt/key leakage.
8. **Respond** - recommendations are rebuilt from the **database record**; the model's sentence is returned separately as `aiExplanation`.

## Hallucination control

| Risk | Control |
|---|---|
| Invented service / id / provider | Model sees only retrieved candidates. Unknown ids are dropped; ids in prose that are not candidates reject the reply. Service details in the response come from MongoDB, never from model text. |
| Invented prices | Any currency amount in the reply must equal a retrieved price or a number the customer wrote, else 502. The prompt also tells the model not to quote prices (the app shows verified ones). |
| Invented policies | Policy answers use `platformFacts` (generated from `ACTOR_TRANSITIONS`, `MIN_LEAD_MINUTES`, `MAX_DAYS_AHEAD`, `REVIEW_EDIT_WINDOW_DAYS`, ...). Fees, refunds, payment methods etc. are listed under `cannotVerify`. |
| Inactive / ineligible results | Same pipeline as `GET /services`: active service, active category, **verified + active** provider; plus provider currently available (an unavailable provider would make `POST /bookings` answer 409). |
| No match | `/recommendations` returns an empty list and an honest message without calling the provider (`aiGenerated: false`). In chat the model is told there are no candidates. |
| False booking claims | Replies such as "I've booked / cancelled ..." are rejected (the assistant has no such ability). |

## Security

- **AuthN/Z**: reuses `protect`; customers only (providers/admins get 403). Identity comes from the token, never from the body; fields such as `system`, `role`, `userId`, `model`, `tools` are refused with 403.
- **Rate limiting**: per authenticated user (`AI_RATE_LIMIT_*`), on top of the global limiter; invalid requests count too.
- **Prompt injection**: static system prompt; all user, history and provider-written text is JSON data with `<`/`>` stripped, so delimiters cannot be forged; client "assistant" turns are untrusted and only labelled strings; the model has no tools, cannot run code and has no database access; output is validated; a per-process canary token detects system-prompt leaks.
- **Data minimisation**: nothing is stored (stateless; the client sends history). E-mails and long numbers are redacted before the provider call. Only public provider fields are retrieved (no phone/e-mail). Booking context is limited to the caller's own non-sensitive fields.
- **Secrets**: the key is read from the environment, is a non-enumerable property (does not appear in JSON/console output), is only sent in the `Authorization` header to `AI_BASE_URL`, and redirects are refused. Responses, `/ai/status` and logs never contain it.
- **Logging**: only the HTTP status or error *name* of provider/DB failures. No prompts, answers, conversation text or provider response bodies are logged.
- **Errors**: consistent `{ success:false, message, code? }`; no stack traces from this module.
- **Input**: 1-1000 characters per message, at most 10 history items of 1-1000 characters, request body limited to 10 KB by the app, NoSQL operators stripped by the existing sanitiser, regex terms escaped and capped.

## Error codes

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | - | Validation failed (`errors[]`) |
| 401 / 403 | - | Not authenticated / not a customer / forbidden field |
| 429 | `AI_RATE_LIMITED` | Per-user AI limit reached |
| 502 | `AI_INVALID_RESPONSE` | Provider answered, but the answer failed validation |
| 503 | `AI_DISABLED` | `AI_ENABLED` is not true |
| 503 | `AI_NOT_CONFIGURED` | Enabled, but key/base URL/model missing |
| 503 | `AI_PROVIDER_UNAVAILABLE` | Network error or provider HTTP error (incl. 401/429/5xx from the provider) |
| 503 | `AI_RETRIEVAL_FAILED` | MongoDB read failed |
| 504 | `AI_PROVIDER_TIMEOUT` | No answer within `AI_TIMEOUT_MS` |

There are **no canned AI answers**: if the provider fails, the caller gets an error, not a made-up reply.
The only server-written text is the clearly flagged (`aiGenerated: false`) "no matching service" message.

## Testing

See [AI_SETUP_GUIDE.md](AI_SETUP_GUIDE.md#testing). Summary:

| File | Needs MongoDB | Covers |
|---|---|---|
| `tests/ai.unit.test.js` | no | config, sanitiser, keywords, validator, prompt builder, provider adapter (timeout, errors, key never logged) |
| `tests/ai.http.test.js` | no (models stubbed) | full HTTP stack: auth, validation, recommendations, no match, invalid/leaking replies, timeout, provider errors, injection, redaction, booking-status scope |
| `tests/ai.ratelimit.test.js`, `ai.disabled.test.js`, `ai.unconfigured.test.js` | no | rate limiting, disabled mode, missing configuration |
| `tests/ai.db.test.js` | **yes** (`*_test` database) | inactive service / inactive category / rejected, deactivated, unavailable provider exclusion, no private fields, assistant cannot change bookings |

## Known limitations

- Retrieval is keyword-based (English plus a few Roman-Urdu words, with a small synonym table) because the schema has no text index and no schema changes were made. A request phrased with words that appear nowhere in the service text or category description may find nothing. A text index or embeddings would improve recall.
- The free-text `reply` is model-written. Ids, prices, booking claims and leaks are checked, but a model could still mis-describe a service in prose. Authoritative data is in `recommendations[].service`.
- Replies are not streamed.
- Conversation history is supplied by the client (stateless server). Only the last 6 turns are used.
- Provider outages surface as errors (by design); there is no secondary provider.
- Rate-limit counters are in process memory (same as the existing limiters); use a shared store if you run several instances.
- Language quality depends on the configured model.
