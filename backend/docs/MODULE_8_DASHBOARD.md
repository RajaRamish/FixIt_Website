# Module 8 – Admin Dashboard APIs & Analytics (backend only)

Base URL: `/api/v1/admin/dashboard`. **Admin token required for all routes** (401 without token, 403 for customers/providers; checked before validation). All routes are `GET`, read-only, and answer `{ "success": true, "data": … }`. Errors use the usual `{ success:false, message, errors:[{field,message}] }` with 400.

**No invented numbers:** empty data gives `0`; averages/shares with nothing to average are `null`. Everything is computed from MongoDB aggregations (`$group`, `$facet`) over real collections. Dates are calendar dates `YYYY-MM-DD` in the business time zone (UTC+05:00); both ends are inclusive.

## 1. `GET /overview`
```json
{ "overview": {
  "users":      { "total": 8, "customers": 3, "providers": 4, "admins": 1 },
  "providers":  { "withProfile": 4, "verified": 2, "pendingVerification": 1, "rejected": 1 },
  "services":   { "total": 4, "active": 3, "inactive": 1 },
  "categories": { "total": 3, "active": 3 },
  "bookings":   { "total": 9, "pending": 2, "accepted": 1, "inProgress": 0, "completed": 4, "cancelled": 1, "rejected": 1 },
  "reviews":    { "total": 4, "published": 3, "hidden": 1, "averageRating": 4 } } }
```
`users.providers` = provider accounts; `providers.*` = provider profiles. `averageRating` = published reviews only (hidden ones are excluded everywhere, as in Module 6).

## 2. `GET /bookings`
Query: `dateFrom`, `dateTo` (default: last 30 days), `status` (optional), `groupBy=day|week|month` (default `day`; ISO weeks `2025-W11`). Max span: 366 days for `day`, 1830 days otherwise. Range and grouping use `createdAt` (when the booking was made).
Returns `range` (echoes the resolved dates), `totals {total, byStatus}`, `completedVsCancelled {completed, cancelled, completedShare, cancelledShare}` and `series [{period, total, byStatus}]` (only periods that have bookings).

## 3. `GET /providers`
Query: `dateFrom`, `dateTo` (default: last 365 days), `groupBy` (default `month`).
Returns `totals {providerAccounts, profiles}`, `byVerification {pending, verified, rejected}`, `byAccountStatus {active, inactive}`, `byAvailability`, and `registrations {total, series[{period,count}]}` (by profile creation date). The status counts are current totals, not limited by the range.

## 4. `GET /services`
Query: `limit` (1-20, default 5), `minReviews` (1-1000, default 3).
Returns `totals`, `byCategory [{categoryId, name, total, active, inactive}]` (includes categories with 0 services), `mostReviewed` and `highestRated {minReviews, services}` (only services with ≥ `minReviews` published reviews). Review numbers come from the `averageRating`/`totalReviews` fields maintained by Module 6.

## 5. `GET /reviews`
Query: optional `dateFrom`, `dateTo` (no range = all time).
Returns `totals {total, published, hidden}`, `averageRating`, `distribution {1..5}` (published only) and `moderation {published, hidden}`.

## 6. `GET /recent-activity`
Query: `type=users|providers|services|bookings|reviews` (omit for all five), `page`, `limit` (≤50, default 10). Newest first; each section has its own `{ items, pagination }`.
Only whitelisted fields are returned:
users `name, role, isActive, createdAt` · providers `businessName, verificationStatus, isActive, isAvailable, createdAt` · services `title, isActive, basePrice, priceType, category.name, provider.businessName, createdAt` · bookings `status, bookingDate, preferredTime, agreedPrice, serviceSnapshot.{title, providerBusinessName}, createdAt` · reviews `rating, status, serviceTitle, provider.businessName, createdAt`.
Never returned: e-mails, phones, addresses, passwords/hashes, tokens, booking contact details or notes, review text, customer identities on bookings/reviews.

## Indexes added (each serves a dashboard query)
`Booking {createdAt:-1, status:1}`, `Review {createdAt:-1}`, `Service {createdAt:-1}`, `{totalReviews:-1, averageRating:-1}`, `{averageRating:-1, totalReviews:-1}`, `User {createdAt:-1}`, `{role:1}`.

## Changed files
New: `utils/dateRange.js`, `validators/dashboardValidators.js`, `services/dashboardService.js`, `controllers/dashboardController.js`, `routes/adminDashboardRoutes.js`, `tests/dashboard.test.js`.
Modified: `routes/index.js`, `models/Booking.js`, `models/Review.js`, `models/Service.js`, `models/User.js` (indexes only).
