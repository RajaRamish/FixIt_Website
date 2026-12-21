# FixIt Backend

REST API for **FixIt**, a local repair & service booking platform. Customers find and book verified local providers (plumbers, electricians, AC technicians ...), providers manage their profile, services and bookings, and admins verify providers, moderate content and watch platform statistics.

Stack: **Node.js 22+, Express 4, MongoDB, Mongoose 9** (CommonJS). Authentication uses JWT; authorization is role based (`customer`, `provider`, `admin`).

## Contents
1. [Requirements](#requirements)
2. [Installation](#installation)
3. [MongoDB setup](#mongodb-setup)
4. [Environment configuration](#environment-configuration)
5. [Seeding](#seeding)
6. [Running the server](#running-the-server)
7. [Automated tests](#automated-tests)
8. [API overview](#api-overview)
9. [Module documentation](#module-documentation)
10. [Production deployment notes](#production-deployment-notes)

## Requirements
- Node.js **22 or newer** and npm (`engines` in `package.json`)
- MongoDB 5.0+ (local install, Docker, or MongoDB Atlas). Dashboard analytics use standard aggregation operators available in 5.0+.

## Installation
```powershell
cd backend
npm install
Copy-Item .env.example .env      # then edit .env (see below)
```
`.env` is ignored by Git (see `.gitignore`). Never commit it, never paste its contents into issues or chat.

## MongoDB setup
Pick one:
- **Local:** install MongoDB Community and start it, then use `MONGO_URI=mongodb://127.0.0.1:27017/fixit`.
- **Atlas:** create a cluster, create a database user with a strong password, allow your server's IP address in *Network Access*, and copy the `mongodb+srv://...` connection string into `MONGO_URI` (kept only in `.env` / your host's secret store).

Collections and indexes are created automatically on start-up (unique indexes are built before the server accepts traffic).

## Environment configuration
Copy `.env.example` to `.env`. The server validates the configuration on start and refuses to boot with a clear message when something is wrong.

| Variable | Required | Description |
|---|---|---|
| `PORT` | no (5000) | HTTP port |
| `NODE_ENV` | no (`development`) | `development`, `production` or `test` |
| `MONGO_URI` | **yes** | MongoDB connection string |
| `JWT_SECRET` | **yes** | At least 32 random characters. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `JWT_EXPIRES_IN` | no (`7d`) | Token lifetime, e.g. `30m`, `12h`, `7d` |
| `CLIENT_URL` | no | Allowed browser origin(s), comma-separated, exact match (CORS) |
| `BCRYPT_ROUNDS` | no (12) | 10-14 |
| `RATE_LIMIT_MAX` | no (300) | General requests per window per IP |
| `AUTH_RATE_LIMIT_MAX` | no (10) | Login / password-change attempts per window per IP |
| `REGISTER_RATE_LIMIT_MAX` | no (20) | Registrations per window per IP |
| `TRUST_PROXY` | no (0) | Number of reverse proxies in front of the API (1 on Render) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | only for `seed:admin` | First admin account; remove `ADMIN_PASSWORD` afterwards |
| `TEST_MONGO_URI` | only for `npm test` | Test database; the database name **must end in `_test`** |
| `AI_ENABLED` | no (`false`) | Turns the AI assistant on. When off or incomplete, only `/api/v1/ai/*` answers 503 |
| `AI_PROVIDER` | no (`openai-compatible`) | AI adapter (OpenAI-compatible chat completions) |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | when `AI_ENABLED=true` | Provider secret, base URL (https in production) and model. Never commit the key |
| `AI_TIMEOUT_MS` / `AI_MAX_TOKENS` | no (30000 / 1000) | Provider timeout and answer length limit |
| `AI_RATE_LIMIT_WINDOW_MS` / `AI_RATE_LIMIT_MAX` | no (60000 / 10) | AI requests per customer per window |
| `AI_JSON_MODE` | no (`false`) | Ask the provider for JSON mode (only if supported) |

## Seeding
```powershell
npm run seed:admin        # creates the first admin from ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed:categories   # inserts the default service categories (safe to re-run)
```
- Admin accounts cannot be created through public registration (the `admin` role is rejected there). Run `seed:admin` once, then delete `ADMIN_PASSWORD` from `.env`.
- `seed:categories` skips categories that already exist (case-insensitive name match).

## Running the server
```powershell
npm run dev      # development, auto-restart with nodemon
npm start        # production-style start
```
Health check: `GET http://localhost:5000/api/v1/health`

## Automated tests
```powershell
npm test
```
- Uses Node's built-in test runner, no extra dependencies. Tests run serially against a real MongoDB.
- The suite **wipes its database on every run**, so it only runs against a database whose name ends in `_test` (default `mongodb://127.0.0.1:27017/fixit_test`, override with `TEST_MONGO_URI`). Any other database name is refused **before** anything is created or deleted (verified by `tests/safety.test.js`).
- No secrets are needed: a throw-away `JWT_SECRET` is generated per run when none is set.
- Suites: auth, categories, providers, services, bookings (incl. concurrency/idempotency), reviews, notifications, dashboard, CORS preflight and test-database safety.
- AI assistant suites (`tests/ai.*.test.js`) use a local mock provider and never call a paid API. All except `ai.db.test.js` run **without** MongoDB: `node --test tests/ai.unit.test.js tests/ai.http.test.js tests/ai.ratelimit.test.js tests/ai.disabled.test.js tests/ai.unconfigured.test.js`.

Dependency audit:
```powershell
npm audit
npm audit --omit=dev      # production dependencies only
```

## API overview
- **Base URL:** `http://localhost:5000/api/v1` (production: `https://<your-api-host>/api/v1`)
- **Format:** JSON. Success: `{ "success": true, "message"?, "data"?, "pagination"? }`. Error: `{ "success": false, "message", "errors"? }` with field-level `errors` for validation failures (400).
- **Auth:** `Authorization: Bearer <token>` (from register / login).
- **Status codes:** 400 validation, 401 not authenticated, 403 wrong role / forbidden field, 404 not found (also used for resources that belong to someone else), 409 conflict (duplicate, invalid state change), 429 rate limited.
- **Pagination:** `?page=1&limit=10` (limit max 50) -> `pagination: { page, limit, total, pages }`.
- **Idempotent booking creation:** send an `Idempotency-Key` header (8-100 chars: letters, digits, `-`, `_`) with `POST /bookings`; retries return the original booking.

## Module documentation
| Module | Topic | Documentation |
|---|---|---|
| 1 | Foundation & authentication | [below](#module-1--authentication) |
| 2 | Service categories | [below](#module-2--service-categories) |
| 3 | Provider management | [docs/MODULE_3_PROVIDERS.md](docs/MODULE_3_PROVIDERS.md) |
| 4 | Service management | [docs/MODULE_4_SERVICES.md](docs/MODULE_4_SERVICES.md) |
| 5 | Booking management | [docs/MODULE_5_BOOKINGS.md](docs/MODULE_5_BOOKINGS.md) |
| 6 | Reviews & ratings | [docs/MODULE_6_REVIEWS.md](docs/MODULE_6_REVIEWS.md) |
| 7 | Notifications (in-app) | [docs/MODULE_7_NOTIFICATIONS.md](docs/MODULE_7_NOTIFICATIONS.md) |
| 8 | Admin dashboard & analytics | [docs/MODULE_8_DASHBOARD.md](docs/MODULE_8_DASHBOARD.md) |
| 9 | AI assistant (optional) | [docs/AI_MODULE.md](docs/AI_MODULE.md), [docs/AI_API_CONTRACTS.md](docs/AI_API_CONTRACTS.md), [docs/AI_SETUP_GUIDE.md](docs/AI_SETUP_GUIDE.md) |

### Module 1 – Authentication
| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | public (rate limited) | Register as `customer` or `provider` (`name`, `email`, `password`, `role`, `phone` (required for providers), optional `city`, `address`). `admin` is refused |
| POST | `/auth/login` | public (rate limited) | `email` + `password` -> token |
| GET | `/auth/me` | any role | Current profile |
| PUT | `/auth/me` | any role | Update own name / phone / city / address |
| PUT | `/auth/change-password` | any role | `currentPassword` + `newPassword`; older tokens stop working |
| GET | `/auth/admin-check` | admin | Role-authorization probe (see production notes) |

### Module 2 – Service categories
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/categories` | public | Active categories (`page`, `limit`, `q`, `sort`) |
| GET | `/categories/:id` | public | One active category |
| POST | `/admin/categories` | admin | Create (`name`, optional `description`, `icon`, `image`) |
| GET | `/admin/categories` | admin | List all (`isActive`, `q`, `sort`, pagination) |
| GET | `/admin/categories/:id` | admin | One category |
| PUT | `/admin/categories/:id` | admin | Update |
| PATCH | `/admin/categories/:id/status` | admin | `{ "isActive": true\|false }` |
| DELETE | `/admin/categories/:id` | admin | Delete (409 while providers, services or bookings use it) |

Each of the other modules' documents contains the full endpoint tables, validation rules and PowerShell test commands.

### Module 9 - AI assistant (optional)
Helps customers describe a problem, find real services, understand booking and get platform answers. It reads the database but **never** creates or changes bookings. Full documentation: [docs/AI_MODULE.md](docs/AI_MODULE.md), exact contracts: [docs/AI_API_CONTRACTS.md](docs/AI_API_CONTRACTS.md), setup and frontend connection: [docs/AI_SETUP_GUIDE.md](docs/AI_SETUP_GUIDE.md).

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/ai/status` | public | `enabled` / `configured` / `available` and limits (no secrets) |
| POST | `/ai/chat` | customer | `message` (1-1000) + optional `history` -> reply, grounded recommendations, booking next step |
| POST | `/ai/recommendations` | customer | `problem` (+ `limit` 1-5) -> real, eligible services |

AI errors add a `code` field (`AI_DISABLED`, `AI_NOT_CONFIGURED`, `AI_RATE_LIMITED`, `AI_PROVIDER_UNAVAILABLE`, `AI_PROVIDER_TIMEOUT`, `AI_INVALID_RESPONSE`, `AI_RETRIEVAL_FAILED`).

## Production deployment notes
**Configuration checklist**
- `NODE_ENV=production` (hides stack traces in error responses).
- `JWT_SECRET`: a new, random value of 48+ characters, different from every other environment. Rotating it logs everyone out.
- `MONGO_URI`: a dedicated production database user with least privilege (read/write on the `fixit` database only); on Atlas restrict *Network Access* to your host's IPs instead of `0.0.0.0/0`.
- `CLIENT_URL`: the exact production frontend origin(s), e.g. `https://app.example.com` (no trailing slash, no wildcards). Unknown origins are refused. The allowed request headers are `Content-Type`, `Authorization` and `Idempotency-Key`.
- `TRUST_PROXY`: set to the number of proxies in front of the API (1 on Render / Heroku / most PaaS), otherwise rate limiting sees the proxy's IP instead of the client's.
- `BCRYPT_ROUNDS=12` (or higher if your CPU allows). Keep the rate limits (`AUTH_RATE_LIMIT_MAX`, `REGISTER_RATE_LIMIT_MAX`) conservative.
- Store all secrets in the host's secret manager / environment settings, never in the repository or a container image. `.env` is only for local development.
- Start with `npm start` (`node src/server.js`); use `npm ci --omit=dev` in the build step. Point the platform health check at `GET /api/v1/health`. The process shuts down gracefully on `SIGTERM`/`SIGINT`.
- Run `npm run seed:admin` once (then remove `ADMIN_PASSWORD`) and `npm run seed:categories`.
- AI assistant: keep `AI_API_KEY` in the host's secret manager, use an `https` `AI_BASE_URL`, and set a provider-side spending limit. The assistant is off unless `AI_ENABLED=true`.
- Serve only over HTTPS (terminate TLS at the platform / reverse proxy). Helmet security headers, request-body size limit (10 KB), NoSQL-operator sanitisation and rate limiting are already enabled in the app.

**Operational notes**
- Back up MongoDB (Atlas continuous backups or scheduled dumps) and test restores.
- Never run `npm test` against production: it only accepts `*_test` databases, but keep `TEST_MONGO_URI` separate anyway.
- Notifications are in-app only; no e-mail / SMS / push provider is configured. Payments are not implemented (prices are reference prices).

## Enabling the AI Assistant
In `backend/.env` set `AI_ENABLED=true`, `AI_PROVIDER=openai-compatible`, `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL` (values from your provider), then restart the backend.

## Running tests
`npm test` needs MongoDB at `127.0.0.1:27017`, or set `TEST_MONGO_URI`. Some booking tests may need a replica set; verification used one.
