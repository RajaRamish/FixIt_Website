# Module 6 – Reviews & Ratings

Base URL: `/api/v1`. Same response format as earlier modules.

## Data model – `Review`

| Field | Type | Who can write | Notes |
|---|---|---|---|
| `customer` | ObjectId → User | system | the reviewer (token) |
| `provider` | ObjectId → ProviderProfile | system | taken from the booking |
| `service` | ObjectId → Service | system | taken from the booking |
| `booking` | ObjectId → Booking | customer (as `bookingId`, create only) | **unique**: one review per booking |
| `serviceTitle` | String | system | snapshot, so the review still reads correctly if the service is renamed/deleted |
| `rating` | Integer 1-5 | customer | must be a JSON **number** (`"5"`, `4.5`, `[5]` → 400) |
| `comment` | String 3-1000 | customer | optional; no `<` `>`; `""` clears it on update |
| `editedAt` | Date | system | set whenever the customer edits (edits are never silent) |
| `status` | `published` \| `hidden` | admin | moderation |
| `moderationNote`, `moderatedBy`, `moderatedAt` | | admin | who hid it and why |

Also added (additive, default 0): `Service.averageRating`, `Service.totalReviews` (shown in the public service responses). `ProviderProfile.averageRating` / `totalReviews` already existed. **Nobody can write these through the API**: any attempt returns 403.

## Rules

* **Who can review:** only the customer who owns the booking, and only when the booking is **`completed`**. Pending, accepted, in-progress, rejected and cancelled bookings → **409**. Someone else's booking → **404** (not 403).
* **One review per booking:** unique index, also under simultaneous requests (one 201, the rest 409). If the review is later deleted, the booking can be reviewed again.
* **Customer edit/delete:** allowed for **30 days** after writing (edit) / any time (delete), but **never while the review is hidden** by an admin (409). Edits set `editedAt`.
* **Visibility:** only `published` reviews appear publicly, in the provider's own list, and in the ratings. A provider's/service's reviews are public only while the provider is verified and active and the service is publicly visible (otherwise 404).
* **Reviewer privacy:** public responses show `"Ali R."` (first name + last initial); never e-mail, user id or moderation data.
* **Providers** can only *read* their own reviews. There is no provider route that edits, deletes, hides or rates.
* **Moderation:** admins can **hide** (note required) and **restore**, and **delete a review only after hiding it** (409 otherwise). Admins can never change a review's rating or text (403 if they try); hiding records `moderatedBy`, `moderatedAt`, `moderationNote`. The author can see that a review was hidden and why.
* **Not included (no endpoint was requested):** customer/provider "report review" flags. Admins can list hidden reviews with `status=hidden`.

## Rating aggregation

After every create, edit, delete, hide and restore, the provider's and the service's `averageRating` (rounded to 2 decimals) and `totalReviews` are **recalculated from the published reviews themselves**, never incremented. Each recalculation re-reads after writing and repeats until the stored value matches the reviews, so concurrent writes cannot leave a stale value (verified by a test that writes 8 reviews at once).

## Customer endpoints (token + `customer` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| POST | `/reviews` | `bookingId`*, `rating`*, `comment` | 201 `data.review` |
| GET | `/reviews/my` | `page`, `limit`, `rating`, `sort` | 200 `data.reviews` + `pagination` (includes `status`, moderation note) |
| PUT | `/reviews/:id` | `rating` and/or `comment` (≥1) | 200 |
| DELETE | `/reviews/:id` | – | 200 |

`sort` for all review lists: `newest` (default), `oldest`, `highest`, `lowest`.

## Public endpoints (no token)

| Method | Path | Query | Success |
|---|---|---|---|
| GET | `/providers/:id/reviews` | `page`, `limit` (≤50), `rating` (1-5), `service` (id), `sort` | 200 `data.{provider, summary, reviews}` + `pagination` |
| GET | `/services/:id/reviews` | `page`, `limit`, `rating`, `sort` | 200 `data.{service, summary, reviews}` + `pagination` |

`summary` = `{ averageRating, totalReviews, distribution: {1..5} }` for *all* published reviews (not only the current page). `:id` for providers is the ProviderProfile id.

## Provider endpoint (token + `provider` role)

| Method | Path | Query | Success |
|---|---|---|---|
| GET | `/providers/reviews` | `page`, `limit`, `rating`, `service`, `sort` | 200 `data.{summary, reviews}` (own profile only; each review includes its `booking` id) |

## Admin endpoints (token + `admin` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| GET | `/admin/reviews` | `page`, `limit`, `status`, `provider`, `service`, `customer`, `rating`, `q` (comment, service title, customer, provider), `sort` | 200 (includes hidden) |
| PATCH | `/admin/reviews/:id/status` | `{ "status": "hidden\|published", "note": "required when hiding" }` | 200 |
| DELETE | `/admin/reviews/:id` | – (review must be hidden) | 200 |

## Errors

400 validation · 401 · 403 wrong role / forbidden field · 404 not found (or not yours / not public) · 409 booking not completed, already reviewed, under moderation, edit window closed, already hidden/published, delete a published review.
