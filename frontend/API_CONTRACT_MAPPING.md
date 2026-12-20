# Verified FixIt API contract map

This mapping was built from the supplied backend archive: `src/routes/index.js`, mounted route files, controllers, validators, module docs, and `docs/AI_API_CONTRACTS.md`. The frontend base URL is `VITE_API_BASE_URL` (defaults to `http://localhost:5000/api/v1`). This file describes the backend contract; it does not change backend code.

## Shared response and error rules

- JSON success envelope: `{ success: true, message?, data?, pagination? }`. Resource lists use `data.<plural>` and optional pagination `{ page, limit, total, pages }`; detail/create/update responses use `data.<singular>`. Dashboard/AI response nesting is called out separately below.
- Error envelope: `{ success: false, message, code?, errors?: [{ field, message }] }`. Backend-wide errors include validation `400`, unauthenticated `401`, forbidden role/field `403`, hidden/not-owned resource `404`, conflict `409`, and throttling `429`; backend/configuration errors may return `5xx`. AI also returns machine-readable codes. Keep backend messages where safe rather than synthesizing success data.
- Authenticated requests use `Authorization: Bearer <token>`. Protected endpoints enforce roles server-side; client route guards are navigation only.
- Pagination uses `page`, `limit` (maximum 50 unless an endpoint specifies otherwise). Parameter lists below are backend-validated; send only listed fields.

## Authentication and account

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| Register | `POST /auth/register` | Public | `{ name, email, password, role?, phone?, city?, address? }`; role may be `customer` or `provider`; provider requires phone; admin signup is rejected | `data: { user, token }` (201) | 400 validation, 403 prohibited role, 409 duplicate identity, 429 rate limit |
| Login | `POST /auth/login` | Public | `{ email, password }` | `data: { user, token }` | 400 validation, 401 invalid credentials, 429 rate limit |
| Current account | `GET /auth/me` | Any authenticated role | none | `data: { user }` | 401, 403 deactivated account |
| Update account | `PUT /auth/me` | Any authenticated role | Own `name`, `phone`, `city`, `address` fields only | `data: { user }` | 400, 401 |
| Change password | `PUT /auth/change-password` | Any authenticated role | `{ currentPassword, newPassword }` | `data: { token }` (fresh token; prior tokens invalidated) | 400, 401, 429 |

## Public marketplace

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| Active categories | `GET /categories` | Public | `page`, `limit`, `q`, `sort` (`name`, `-name`, `createdAt`, `-createdAt`) | `data.categories` + pagination | 400 |
| Category detail | `GET /categories/:id` | Public | Mongo category ID | `data.category` | 400 invalid ID, 404 inactive/missing |
| Search/filter services | `GET /services` | Public | `page`, `limit`, `q`, `category`, `provider`, `serviceArea`, `minPrice`, `maxPrice`, `priceType`, `isAvailable`, `sort` (`createdAt`, `-createdAt`, `basePrice`, `-basePrice`, `averageRating`, `-averageRating`) | `data.services` + pagination | 400 invalid/repeated query or range |
| Public service detail | `GET /services/:id` | Public | Mongo service ID | `data.service` with safe provider fields only | 400 invalid ID, 404 service not publicly visible |
| Service reviews | `GET /services/:id/reviews` | Public | `page`, `limit`, `rating`, `sort` (`newest`, `oldest`, `highest`, `lowest`) | `data: { service, summary, reviews }` + pagination | 400, 404 not public |
| Provider reviews | `GET /providers/:id/reviews` | Public | `page`, `limit`, `rating`, `service`, `sort` | `data: { provider, summary, reviews }` + pagination | 400, 404 not public |

Public services are limited to active services in active categories from verified, active providers. Public responses do not expose provider phone, e-mail, or user ID. Provider `isAvailable` is a filter, not a visibility rule.

## Customer workflows

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| Create booking | `POST /bookings` | Customer | `{ serviceId, bookingDate: YYYY-MM-DD, preferredTime: HH:mm, address, city, contactName?, contactPhone?, notes? }`; optional `Idempotency-Key` (8–64 URL-safe chars) | `data.booking` (201; 200 for idempotent replay) | 400 fields/date, 401, 403 wrong role/protected fields, 404 hidden service, 409 unavailable/duplicate/idempotency conflict |
| List own bookings | `GET /bookings/my` | Customer | `page`, `limit`, `status`, `dateFrom`, `dateTo`, `sort` | `data.bookings` + pagination | 400, 401 |
| Own booking detail | `GET /bookings/:id` | Customer | Mongo booking ID | `data.booking` | 400, 401, 404 missing/not owned |
| Cancel own booking | `PATCH /bookings/:id/cancel` | Customer | `{ reason? }` | `data.booking` | 400, 401, 404 not owned, 409 invalid status transition |
| Create review | `POST /reviews` | Customer | `{ bookingId, rating: integer 1–5, comment? }` | `data.review` (201) | 400, 401, 403 protected fields, 404 not owned, 409 booking incomplete/already reviewed |
| List own reviews | `GET /reviews/my` | Customer | `page`, `limit`, `rating`, `sort` | `data.reviews` + pagination | 400, 401 |
| Edit own review | `PUT /reviews/:id` | Customer | `{ rating?, comment? }` (at least one) | `data.review` | 400, 401, 404 not owned, 409 hidden/expired edit window |
| Delete own review | `DELETE /reviews/:id` | Customer | Mongo review ID | Success message | 400, 401, 404 not owned, 409 hidden review |

Booking body field names are exactly `address`, `city`, and `notes`; backend maps them to persisted service address/customer notes. Allowed lifecycle states: `pending`, `accepted`, `rejected`, `in_progress`, `completed`, `cancelled`. No payment endpoint exists.

## Provider workflows

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| Create provider profile | `POST /providers/profile` | Provider | `businessName`, `serviceAreas[]`, `categories[]` required; optional `bio`, `phone`, `profileImage`, `experienceYears`, `isAvailable` | `data.provider` (201) | 400, 401, 403 protected field, 409 profile exists |
| Read own provider profile | `GET /providers/me` | Provider | none | `data.provider` | 401, 403, 404 profile absent |
| Update own provider profile | `PUT /providers/me` | Provider | One or more owner-editable provider fields (same profile fields as above) | `data.provider` | 400, 401, 403 protected field, 404, 409 category still used by a service |
| Update availability | `PATCH /providers/me/availability` | Provider | `{ isAvailable: boolean }` | `data.provider` | 400, 401 |
| Manage own services | `/providers/services` | Provider | `GET` list query: `page`, `limit`, `q`, `category`, `priceType`, `minPrice`, `maxPrice`, `isActive`, `sort`; `POST` body: `title`, `description`, `category`, numeric `basePrice`, optional `priceType`, integer `estimatedDuration`, `image`, `images[]`, `isActive` | GET `data.services`; POST `data.service` | 400, 401, 403 protected fields, 404 missing profile/not owned, 409 duplicate title |
| Own service detail/update/status/delete | `/providers/services/:id` and `/providers/services/:id/status` | Provider | `GET`; `PUT` accepts one or more service fields from create body; `PATCH` `{ isActive: boolean }`; `DELETE` no body | `data.service` for reads/writes; delete message | 400, 401, 403, 404 not owned, 409 conflict |
| List own bookings | `GET /providers/bookings` | Provider | `page`, `limit`, `status`, `dateFrom`, `dateTo`, `sort` | `data.bookings` + pagination | 400, 401, 403 |
| Own booking detail/status | `GET /providers/bookings/:id`; `PATCH /providers/bookings/:id/status` | Provider | Status body `{ status, reason? }`; reason required for `rejected`/`cancelled` | `data.booking` | 400, 401, 403, 404 not assigned, 409 invalid transition |
| Own reviews | `GET /providers/reviews` | Provider | `page`, `limit`, `rating`, `service`, `sort` | `data: { summary, reviews }` + pagination | 400, 401, 403 |

Provider fields `verificationStatus`, `verificationNote`, `verifiedAt`, `isActive`, rating aggregates, ownership IDs, and service-generated fields are read-only to providers; frontend must not send them.

## Admin workflows

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| Categories list/create/detail/update/status/delete | `/admin/categories` and `/:id`, `/:id/status` | Admin | GET query `page`, `limit`, `q`, `sort`, `isActive`; POST/PUT fields `name`, `description?`, `icon?`, `image?`; status `{ isActive }`; DELETE no body | `data.categories` / `data.category`; status `data.category` | 400, 401, 403, 404, 409 category in use |
| Provider verification/status | `/admin/providers`, `/admin/providers/:id`, `/:id/verification`, `/:id/status` | Admin | List `page`, `limit`, `q`, `verificationStatus`, `isAvailable`, `isActive`, `category`, `sort`; verification `{ verificationStatus: verified\|rejected, note? }` (note required on rejection); status `{ isActive }` | list `data.providers`, detail/mutation `data.provider` | 400, 401, 403, 404 |
| Service moderation | `/admin/services`, `/admin/services/:id`, `/:id/status` | Admin | List `page`, `limit`, `q`, `category`, `provider`, `priceType`, `minPrice`, `maxPrice`, `isActive`, `sort`; status `{ isActive }`; DELETE no body | `data.services` / `data.service` | 400, 401, 403, 404, 409 open bookings prevent deletion |
| Booking management | `/admin/bookings`, `/admin/bookings/:id`, `/:id/status` | Admin | List `page`, `limit`, `status`, `customer`, `provider`, `service`, `dateFrom`, `dateTo`, `q`, `sort`; status `{ status: cancelled\|completed, note }` (note required) | list `data.bookings`, detail/mutation `data.booking` | 400, 401, 403, 404, 409 invalid transition |
| Review moderation | `/admin/reviews`, `/admin/reviews/:id/status` | Admin | List `page`, `limit`, `status`, `provider`, `service`, `customer`, `rating`, `q`, `sort`; status `{ status: hidden\|published, note? }` (note required when hiding); DELETE only hidden reviews | `data.reviews` / `data.review` | 400, 401, 403, 404, 409 published deletion/invalid state |
| Analytics | `GET /admin/dashboard/overview`, `/bookings`, `/providers`, `/services`, `/reviews`, `/recent-activity` | Admin | Date/group/status/range filters as validated per endpoint; recent activity `type`, `page`, `limit` | `data.overview`; other analytics `data.analytics`; recent activity `data.activity` | 400, 401, 403 |
| Notification statistics | `GET /admin/notifications/stats` | Admin | none | `data.stats` | 401, 403 |

Dashboard analytics structures are nested objects, not flat count arrays. Overview returns `users`, `providers`, `services`, `categories`, `bookings`, and `reviews`; booking/provider/service/review endpoints return their respective analytics object. Recent activity has per-collection `items` and `pagination` sections.

## Notifications

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| List own notifications | `GET /notifications` | Any authenticated role | `page`, `limit`, `isRead`, `type` | `data: { notifications, unreadCount }` + pagination | 400, 401 |
| Own unread count | `GET /notifications/unread-count` | Any authenticated role | none | `data.unreadCount` | 401 |
| Mark all own read | `PATCH /notifications/read-all` | Any authenticated role | no body | `data.updated` | 401 |
| Mark one own read | `PATCH /notifications/:id/read` | Any authenticated role | none | `data.notification` | 400, 401, 404 not owned |
| Delete own notification | `DELETE /notifications/:id` | Any authenticated role | none | Success message | 400, 401, 404 not owned |

There is no admin endpoint for viewing or modifying other users' notification contents; admin only has aggregate stats.

## AI Assistant

The exact API shapes and validation are confirmed in `docs/AI_API_CONTRACTS.md` and `src/routes/aiRoutes.js`.

| Feature | Method / path | Access | Query / body | Success data | Errors |
|---|---|---|---|---|---|
| AI availability | `GET /ai/status` | Public | none | `data: { enabled, configured, available, limits, capabilities }` (safe flags only) | API/server errors |
| Chat turn | `POST /ai/chat` | Customer | `{ message: string (1–1000), history?: [{ role: user\|assistant, content }] }`; max 10 submitted history turns; no assistant role/prompt/model/control fields | `data: { aiGenerated, intent, reply, followUpQuestion, recommendations[], grounding, bookingNextStep?, disclaimer }` | 400 validation, 401, 403 wrong role/forbidden fields, 429 `AI_RATE_LIMITED`, 502 `AI_INVALID_RESPONSE`, 503 `AI_DISABLED`/`AI_NOT_CONFIGURED`/`AI_PROVIDER_UNAVAILABLE`/`AI_RETRIEVAL_FAILED`, 504 `AI_PROVIDER_TIMEOUT` |
| Recommendations | `POST /ai/recommendations` | Customer | `{ problem: string (1–1000), limit?: integer (1–5, default 3) }` | Same response shape as chat; real service IDs/data in `recommendations[].service`; no matches return empty `recommendations` and `aiGenerated: false` | Same AI status errors as chat |

AI service facts are data-backed; `aiExplanation` is model text. The assistant is stateless (client resubmits history), is not streamed, and cannot create or change bookings. `bookingNextStep` is guidance only and the customer must use the separate booking flow.
