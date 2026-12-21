# AI Assistant - API Contracts

Base URL: `/api/v1`. JSON only. Success: `{ "success": true, "data": ... }`.
Error: `{ "success": false, "message": "...", "code"?: "AI_...", "errors"?: [{ "field", "message" }] }`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/ai/status` | none | Safe availability information |
| POST | `/ai/chat` | Bearer token, role `customer` | One assistant turn (multi-turn through `history`) |
| POST | `/ai/recommendations` | Bearer token, role `customer` | Natural-language problem -> real services |

Request pipeline for the POST routes: token -> role -> AI enabled/configured (503) -> per-user rate limit (429) -> forbidden-field check (403) -> validation (400).

## GET /ai/status

```json
{ "success": true, "data": {
  "enabled": true, "configured": true, "available": true,
  "limits": { "messageMaxChars": 1000, "historyMaxItems": 10, "requestsPerWindow": 10, "windowMs": 60000 },
  "capabilities": { "recommendations": true, "bookingAssistance": true, "faq": true, "performsBookingActions": false }
} }
```
Never contains keys, URLs, model names, prompts or variable names. Use `available` to show or hide the chat widget.

## POST /ai/chat

Request:
```json
{
  "message": "It turns on but does not cool.",
  "history": [
    { "role": "user", "content": "My AC is not working." },
    { "role": "assistant", "content": "Is it not cooling, or is it not turning on?" }
  ]
}
```
| Field | Type | Rules |
|---|---|---|
| `message` | string, required | 1-1000 characters after trimming; control characters removed |
| `history` | array, optional | at most 10 items, each `{ role: "user" \| "assistant", content: 1-1000 chars }`, no other keys. Only the last 6 are used. Treated as untrusted data. |

Forbidden top-level fields (403): `system`, `systemPrompt`, `prompt`, `role`, `user`, `userId`, `customerId`, `model`, `tools`, `temperature`, `maxTokens`.

Response 200:
```json
{
  "success": true,
  "data": {
    "aiGenerated": true,
    "intent": "problem_description",
    "reply": "Thanks. I found an AC repair service that fits.",
    "followUpQuestion": null,
    "recommendations": [
      {
        "service": {
          "id": "64b7f0f0f0f0f0f0f0f0f001",
          "title": "AC Gas Refill & Repair",
          "description": "...",
          "category": { "id": "64b7...", "name": "AC Repair" },
          "price": { "amount": 2500, "type": "starting_from" },
          "estimatedDurationMinutes": 90,
          "rating": { "average": 4.6, "count": 12 },
          "provider": {
            "id": "64b7...", "businessName": "Cool Care", "averageRating": 4.7, "totalReviews": 30,
            "serviceAreas": ["Rawalpindi"], "experienceYears": 7, "isAvailable": true
          }
        },
        "aiExplanation": "It covers AC cooling problems and gas refills."
      }
    ],
    "grounding": { "source": "database", "candidateCount": 1, "matchedCategories": [{ "id": "64b7...", "name": "AC Repair" }] },
    "bookingNextStep": {
      "performedByAssistant": false,
      "requiresCustomerConfirmation": true,
      "endpoint": { "method": "POST", "path": "/api/v1/bookings" },
      "requiredFields": ["serviceId", "bookingDate", "preferredTime", "address", "city"],
      "optionalFields": ["contactName", "contactPhone", "notes"],
      "optionalHeaders": ["Idempotency-Key"]
    },
    "disclaimer": "AI-generated text can be wrong. ..."
  }
}
```
- `recommendations[].service` is built **only from database fields**. `aiExplanation` is the model's text and is kept separate.
- `intent` is one of `problem_description`, `clarification_needed`, `booking_help`, `faq`, `out_of_scope`, `general`.
- `recommendations` may be empty (the model asks a question, answers an FAQ, or nothing matches).
- `bookingNextStep` is present when there are recommendations or `intent` is `booking_help`.
- When the customer asks about "my booking(s)", the model may see the caller's own latest bookings (title, status, date, time).

## POST /ai/recommendations

Request:
```json
{ "problem": "My kitchen water tap is leaking.", "limit": 3 }
```
| Field | Type | Rules |
|---|---|---|
| `problem` | string, required | 1-1000 characters |
| `limit` | integer, optional | 1-5, default 3 |

Response 200: same shape as `/ai/chat` (`history` is not used). When **no eligible service matches**, the provider is not called:
```json
{ "success": true, "data": {
  "aiGenerated": false,
  "intent": "problem_description",
  "reply": "I could not find an available service that matches that description. You can browse the service categories, or describe the problem in a different way.",
  "followUpQuestion": null,
  "recommendations": [],
  "grounding": { "source": "database", "candidateCount": 0, "matchedCategories": [] },
  "disclaimer": "..."
} }
```

## Errors

| Status | `code` | When |
|---|---|---|
| 400 | - | Validation (e.g. empty/too long message, bad history) - `errors[]` lists fields |
| 401 | - | Missing/invalid token |
| 403 | - | Not a customer, or forbidden field in body |
| 429 | `AI_RATE_LIMITED` | Too many assistant requests (`RateLimit-*` headers sent) |
| 502 | `AI_INVALID_RESPONSE` | Unusable provider answer |
| 503 | `AI_DISABLED`, `AI_NOT_CONFIGURED`, `AI_PROVIDER_UNAVAILABLE`, `AI_RETRIEVAL_FAILED` | See AI_MODULE.md |
| 504 | `AI_PROVIDER_TIMEOUT` | Provider too slow |

Example: `{ "success": false, "message": "The AI assistant is currently turned off", "code": "AI_DISABLED" }`
