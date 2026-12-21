# AI Assistant - Setup Guide

## 1. Choose a provider
Any server that implements the OpenAI **chat completions** protocol (`POST {AI_BASE_URL}/chat/completions`,
`Authorization: Bearer <key>`) works. Pick a model that follows JSON instructions reliably.

| Provider | `AI_BASE_URL` | Notes |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | set `AI_MODEL` to a chat model your account can use |
| OpenRouter / Groq / Together / similar | the vendor's OpenAI-compatible base URL | see the vendor's documentation |
| Ollama (local, no cost) | `http://localhost:11434/v1` | any non-empty `AI_API_KEY` (e.g. `ollama`); http is allowed for localhost only in production |
| vLLM / LM Studio | your server's `/v1` URL | same |

## 2. Configure
Copy `.env.example` to `.env` (never commit it) and set:

| Variable | Default | Description |
|---|---|---|
| `AI_ENABLED` | `false` | Master switch |
| `AI_PROVIDER` | `openai-compatible` | Only supported adapter today |
| `AI_API_KEY` | - | Secret. Environment/secret manager only |
| `AI_BASE_URL` | - | Base URL (https required in production, except localhost) |
| `AI_MODEL` | - | Model name |
| `AI_TIMEOUT_MS` | `30000` | 100-120000 |
| `AI_MAX_TOKENS` | `1000` | 50-8000 |
| `AI_RATE_LIMIT_WINDOW_MS` | `60000` | per-customer window |
| `AI_RATE_LIMIT_MAX` | `10` | requests per customer per window |
| `AI_JSON_MODE` | `false` | send `response_format: json_object` (only if your provider supports it) |

Behaviour: invalid *values* (e.g. `AI_TIMEOUT_MS=abc`) stop the server at startup like every other variable.
A *missing* key/URL/model only logs a warning naming the missing variables; `/ai/chat` then answers
`503 AI_NOT_CONFIGURED` and the rest of FixIt works normally. Placeholders starting with `YOUR_` count as unset.

## 3. Run
```powershell
npm install
npm run dev
# status (public)
curl http://localhost:5000/api/v1/ai/status
```
Then log in as a **customer** and call `POST /api/v1/ai/chat` with `Authorization: Bearer <token>`:
```powershell
$body = @{ message = "My kitchen water tap is leaking" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/ai/chat -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" -Body $body
```
For useful answers the database needs categories and verified providers with active services
(`npm run seed:categories`, then providers/services through the normal APIs).

## 4. Connecting the frontend (no frontend code was changed)
1. `GET /ai/status` once; show the assistant only if `data.available` is true.
2. Keep the conversation in component state. For each send: `POST /ai/chat` with `message` and the previous turns as `history` (`{role:'user'|'assistant', content}`; use the `reply` text for assistant turns). Do not send anything else.
3. Render `data.reply`; if `followUpQuestion` is set, show it as the next prompt (it is also part of the conversation).
4. For each `recommendations[i]` render `service` (title, price, rating, provider) from the **verified** `service` object and show `aiExplanation` as clearly AI-written text. Link to your existing service detail/booking screen using `service.id`.
5. Booking: open your normal booking form and, **after the customer confirms**, call the existing `POST /api/v1/bookings` (`bookingNextStep` lists the fields). The assistant never books.
6. Handle errors by `code`: `AI_RATE_LIMITED` (wait, honour `Retry-After`), `AI_DISABLED`/`AI_NOT_CONFIGURED`/`AI_PROVIDER_UNAVAILABLE`/`AI_PROVIDER_TIMEOUT` (show "assistant unavailable, browse services instead" and keep the normal search working), `AI_INVALID_RESPONSE` (offer retry), 401 (log in), 403 (assistant is for customers).
7. Show `disclaimer` somewhere in the widget. Set a client timeout a little above `AI_TIMEOUT_MS`.
8. CORS needs no change (`Authorization` and `Content-Type` are already allowed).

## Testing
```powershell
npm test                        # whole suite (needs MongoDB; database name must end in _test)
node --test tests/ai.unit.test.js tests/ai.http.test.js tests/ai.ratelimit.test.js tests/ai.disabled.test.js tests/ai.unconfigured.test.js   # AI tests that need NO database
node --test tests/ai.db.test.js # AI tests against the test database
```
No real AI call is ever made: tests start a local HTTP server that imitates the provider. A throw-away fake key is generated per run.

```powershell
npm audit
npm audit --omit=dev
```

## Troubleshooting
| Symptom | Cause |
|---|---|
| `503 AI_DISABLED` | `AI_ENABLED` is not `true` |
| `503 AI_NOT_CONFIGURED` | key, base URL or model missing (see the startup warning) |
| `503 AI_PROVIDER_UNAVAILABLE` | wrong key/URL/model, provider down or quota exceeded (check server log line `AI provider responded with HTTP <status>`) |
| `504 AI_PROVIDER_TIMEOUT` | raise `AI_TIMEOUT_MS` or use a faster model |
| `502 AI_INVALID_RESPONSE` | model did not return the required JSON, or quoted an unverifiable price/id; try a stronger model or `AI_JSON_MODE=true` |
| Always "no matching service" | no active service from a verified, available provider mentions the problem words |
