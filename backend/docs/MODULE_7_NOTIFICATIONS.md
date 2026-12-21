# Module 7 – Notifications (in-app only)

Base URL: `/api/v1`. Same response format as earlier modules. No e-mail, SMS, WhatsApp or push, and no new dependencies.

## Data model – `Notification`

| Field | Type | Notes |
|---|---|---|
| `recipient` | ObjectId → User | who the notification belongs to |
| `type` | enum | see "Events" |
| `title`, `message` | String | ≤120 / ≤500 chars |
| `booking`, `service` | ObjectId (optional) | related records, when applicable |
| `isRead`, `readAt` | Boolean, Date | `readAt` keeps the time of the **first** read |
| `createdAt`, `updatedAt` | Date | timestamps |
| `dedupeKey` | String, **unique** | internal: one value per (event, recipient); never returned |

Indexes: `{recipient, createdAt, _id}` (list), `{recipient, isRead, createdAt}` (unread badge / filter), `{dedupeKey}` unique (duplicate protection), `{type, createdAt}` (admin stats).

## Events

| Event | Type | Recipient |
|---|---|---|
| Customer creates a booking | `booking_received` | provider |
| Provider accepts | `booking_accepted` | customer |
| Provider rejects (reason included) | `booking_rejected` | customer |
| Customer cancels | `booking_cancelled` | provider |
| Provider cancels | `booking_cancelled` | customer |
| Admin cancels | `booking_cancelled` | customer **and** provider |
| Provider starts work (`in_progress`) | `booking_status_changed` | customer |
| Booking completed | `booking_completed` | customer (provider too if an admin completed it) |
| New review | `review_received` | provider (rating only; review text is not copied) |
| Admin verifies / rejects provider | `verification_approved` / `verification_rejected` | provider |
| Admin activates / deactivates provider | `account_activated` / `account_deactivated` | provider |

## Architecture

* `services/notificationService.js` depends on models/constants only; booking, review and provider services call it (no circular dependency). Controllers contain no notification logic.
* Triggers: `bookingService.createBooking` and `bookingService.transition` (after the atomic status update succeeds), `reviewService.create`, `providerService.setVerification` / `setStatus`.
* **A notification failure never fails the original action** (logged, swallowed; covered by a test).
* **No duplicates:** each event has a deterministic key (`booking:<id>:<status>:<recipient>`, `review:<id>:received`, …) protected by the unique index, so concurrent or repeated triggers store one notification. Idempotent booking replays do not notify again. Verification / account-status notifications are sent only when the value really changed.

## User endpoints (any authenticated role, own notifications only)

| Method | Path | Notes | Success |
|---|---|---|---|
| GET | `/notifications` | `page`, `limit` (≤50), `isRead=true\|false`, `type` | 200 `data.{notifications, unreadCount}` + `pagination` |
| GET | `/notifications/unread-count` | | 200 `data.unreadCount` |
| PATCH | `/notifications/read-all` | | 200 `data.updated` (how many changed) |
| PATCH | `/notifications/:id/read` | idempotent | 200 `data.notification` |
| DELETE | `/notifications/:id` | | 200 |

Errors: 401 no/invalid token · 400 invalid id / query value · 404 not found **or belongs to someone else** (never 403, so IDs cannot be probed).

Example item:
```json
{ "_id": "…", "recipient": "…", "type": "booking_accepted", "title": "Booking accepted",
  "message": "Your booking for \"Pipe Leak Repair\" on 2026-12-24 at 10:00 was accepted.",
  "booking": "…", "service": "…", "isRead": false, "createdAt": "…", "updatedAt": "…" }
```

## Admin

| Method | Path | Success |
|---|---|---|
| GET | `/admin/notifications/stats` | 200 `data.stats` = `{ total, read, unread, last24Hours, last7Days, byType }` |

Counts only. There is deliberately **no** admin route to list, read or delete other users' notifications (an admin only sees their own through `/notifications`). Per-delivery logs are not implemented: notifications are written synchronously in-app, there is no external delivery to log.

## Security

Every query includes `recipient: req.user._id`; IDs are validated with `isMongoId`; query values must be single strings from a whitelist; `express-mongo-sanitize` strips operators; request bodies are ignored by all notification routes; `dedupeKey`/`__v` are never serialized.

## Changed files

New: `constants/notificationTypes.js`, `models/Notification.js`, `services/notificationService.js`, `controllers/notificationController.js`, `validators/notificationValidators.js`, `routes/notificationRoutes.js`, `routes/adminNotificationRoutes.js`, `tests/notification.test.js`.
Modified: `routes/index.js`, `services/bookingService.js`, `services/reviewService.js`, `services/providerService.js`.
