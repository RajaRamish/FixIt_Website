# Module 5 – Booking Management

Base URL: `/api/v1`. Response format is the same as earlier modules:
`{ success, message?, data?, pagination?, errors? }`. No payment processing and no card data exist in this module.

## Data model – `Booking`

| Field | Type | Who can write | Notes |
|---|---|---|---|
| `customer` | ObjectId → User | system | the authenticated customer (token), never the body |
| `provider` | ObjectId → ProviderProfile | system | derived from the service |
| `providerUser` | ObjectId → User | system | provider's login account (ownership checks); **never returned** |
| `service` | ObjectId → Service | customer (as `serviceId`) | must be bookable (see rules) |
| `serviceSnapshot` | `{ title, categoryId, categoryName, priceType, estimatedDuration, providerBusinessName }` | system | copied at booking time |
| `agreedPrice` | Number | system | `Service.basePrice` at booking time (a reference price for `hourly` / `starting_from` services) |
| `bookingDate` | `YYYY-MM-DD` | customer | business time zone (Pakistan, UTC+05:00) |
| `preferredTime` | `HH:mm` (24h) | customer | |
| `scheduledAt` | Date | system | exact instant of date + time |
| `serviceAddress` | `{ address 5-200, city 2-60 }` | customer | no `<` `>` |
| `contactName`, `contactPhone` | String | customer | default to the customer's account name / phone |
| `customerNotes` | String ≤500 | customer | optional (`notes` in the request) |
| `status` | see lifecycle | system | changed only through the status endpoints |
| `rejectionReason`, `cancellationReason`, `cancelledBy`, `cancelledByRole` | | system | filled by the transition |
| `statusHistory[]` | `{ from, to, by, byRole, at, note, isAdminOverride }` | system | every change, including admin overrides |
| `createdAt`, `updatedAt` | Date | system | |

Internal fields (`duplicateKey`, `idempotencyKey`, `requestFingerprint`) are never returned.

## Status lifecycle

There is no `confirmed` status: the provider **accepting** a request is the confirmation.

```
pending ──► accepted ──► in_progress ──► completed
   │           │              │
   ├► rejected └► cancelled   └► cancelled (admin only)
   └► cancelled
```
`rejected`, `completed` and `cancelled` are final: a booking never leaves them.

| Actor | Allowed transitions |
|---|---|
| Customer | `pending → cancelled`, `accepted → cancelled` |
| Provider | `pending → accepted`, `pending → rejected` (reason), `accepted → in_progress`, `in_progress → completed`, `accepted → cancelled` (reason) |
| Admin | `pending / accepted → cancelled`, `in_progress → completed` (force-complete) or `→ cancelled`; **note required**; recorded with `isAdminOverride: true` |

Anything else → **409** and nothing changes. Transitions are an atomic compare-and-set on the current status, so two simultaneous requests can never both succeed (the loser gets 409).

## Rules

* **Only customers** create bookings (provider/admin → 403).
* **Bookable service:** the service is active, its category is active, its provider is `verified`, `isActive` (profile and account). Otherwise **404** (same as hidden services). A provider with `isAvailable: false` → **409**.
* **Date/time:** real calendar date (`2030-02-31` → 400), `HH:mm`, at least **30 minutes** from now and at most **180 days** ahead (otherwise 400).
* **Protected fields** (`status`, `agreedPrice`, `customer`, `provider`, `serviceSnapshot`, `statusHistory`, …) in a request body → **403**.
* **Ownership (IDOR):** every query includes the caller's identity. Someone else's booking is **404**, never 403, and is never modified.
* **Duplicates:** the same customer cannot hold two *open* bookings for the same service and start time (**409**, enforced by a unique index, also under simultaneous requests). Cancelling/finishing frees the slot.
* **Idempotency:** send `Idempotency-Key: <8-64 chars, A-Z a-z 0-9 _ ->`. A retry with the same key and the same request returns the **original booking (200)** instead of creating another; the same key with a different request → **409**. Keys are per customer.
* **Snapshots:** later edits or deletion of the service never change an existing booking. The provider's phone is shown to the customer only after acceptance.
* **Module 4 integration:** a service with open bookings cannot be deleted (409); deactivating it only stops *new* bookings.

## Customer endpoints (token + `customer` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| POST | `/bookings` | `serviceId`*, `bookingDate`*, `preferredTime`*, `address`*, `city`*, `contactName`, `contactPhone`, `notes`; header `Idempotency-Key` | 201 `data.booking` (200 on idempotent replay) |
| GET | `/bookings/my` | `page`, `limit` (≤50), `status`, `dateFrom`, `dateTo`, `sort` (`-createdAt`,`createdAt`,`-bookingDate`,`bookingDate`,`-scheduledAt`,`scheduledAt`) | 200 `data.bookings` + `pagination` |
| GET | `/bookings/:id` | – | 200 `data.booking` |
| PATCH | `/bookings/:id/cancel` | `{ "reason": "optional, 3-500" }` | 200 |

## Provider endpoints (token + `provider` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| GET | `/providers/bookings` | same filters as `/bookings/my` | 200 (only bookings assigned to the caller) |
| GET | `/providers/bookings/:id` | – | 200 |
| PATCH | `/providers/bookings/:id/status` | `{ "status": "accepted\|rejected\|in_progress\|completed\|cancelled", "reason": "required for rejected and cancelled" }` | 200 |

Providers see the customer's name and the contact details given for the booking, never the account e-mail.

## Admin endpoints (token + `admin` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| GET | `/admin/bookings` | `page`, `limit`, `status`, `customer`, `provider` (ProviderProfile id), `service`, `dateFrom`, `dateTo`, `q`, `sort` | 200 |
| GET | `/admin/bookings/:id` | – | 200 (customer/provider populated, `statusHistory` with actors) |
| PATCH | `/admin/bookings/:id/status` | `{ "status": "cancelled\|completed", "note": "3-500, required" }` | 200 |

`q` searches customer name/e-mail, provider business name, service title, contact name/phone, address, city, or an exact booking id. Booking details are never editable by admins.

## Errors

400 validation (`errors[]` lists fields) · 401 not logged in · 403 wrong role / forbidden field · 404 not found (or not yours) · 409 invalid transition, duplicate, provider unavailable, idempotency conflict, service has open bookings.
