# FixIt - Local Repair & Service Booking Platform

FixIt is a full-stack MERN web application for discovering local repair professionals and managing service bookings. Customers can explore service categories and listings, request a booking, and manage reviews. Providers can maintain profiles and service listings, respond to bookings, and view reviews. Administrators can manage platform records and verify providers.

This project was developed as a Web Technologies semester project.

## Project goals

- Make it easier to find local home, vehicle, and roadside repair services.
- Give customers, providers, and administrators role-specific workflows.
- Present useful service, booking, and account information through clear dashboards.
- Offer an optional AI assistant for service discovery and platform guidance.

## Features

### Customer

- Browse active service categories and available service listings.
- Search and view service details.
- Create and manage bookings.
- View booking status, notifications, and account information.
- Submit and manage reviews where allowed by booking state.
- Ask the optional AI assistant to help describe a repair need or find suitable services.

### Service provider

- Register and maintain a provider profile, service areas, and availability.
- Create, update, and manage service listings.
- Review and respond to customer booking requests.
- View customer reviews and dashboard information.

### Administrator

- Review and manage provider verification.
- Manage categories, providers, services, bookings, and reviews.
- View dashboard statistics and platform activity.

### Platform

- Responsive React interface with public pages and protected role-based dashboards.
- JWT authentication and role-based authorization.
- Validated REST API with pagination, rate limits, secure headers, and MongoDB input sanitization.
- In-app notifications.
- Optional AI assistant. It uses a configured OpenAI-compatible chat-completions provider, retrieves relevant FixIt service information, and does not create or modify bookings.

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React 19, React Router, Bootstrap 5, Bootstrap Icons, Axios, Vite |
| Backend | Node.js 22+, Express 4, Mongoose 9 |
| Database | MongoDB |
| Authentication | JSON Web Tokens (JWT), bcryptjs |
| Validation and security | express-validator, Helmet, express-rate-limit, express-mongo-sanitize, CORS |
| Automated tests | Node.js built-in test runner |

## Repository structure

```text
Fixit_Website/
├── backend/
│   ├── docs/                 # API, AI, and feature-module documentation
│   ├── src/
│   │   ├── config/           # Database, environment, CORS, and AI configuration
│   │   ├── controllers/      # HTTP request handlers
│   │   ├── middleware/       # Authentication, validation, limits, and errors
│   │   ├── models/           # Mongoose data models
│   │   ├── routes/           # REST API routes
│   │   ├── seed/             # Admin and default-category seed scripts
│   │   └── services/         # Business logic and AI integration
│   └── tests/                # Backend test suites
├── frontend/
│   └── src/                  # React pages, components, context, and API services
├── Images/                   # Service imagery used as project assets
└── README.md
```

## Requirements

- Node.js 22 or newer and npm.
- MongoDB running locally or a MongoDB Atlas connection string.
- Git, if cloning the repository.

## Run locally

### 1. Get the project and install dependencies

```powershell
git clone https://github.com/RajaRamish/FixIt_Website.git
cd FixIt_Website

cd backend
npm install
Copy-Item .env.example .env
```

Edit `backend/.env` and set at least `MONGO_URI` and a private `JWT_SECRET`. A local example is:

```env
MONGO_URI=mongodb://127.0.0.1:27017/fixit
JWT_SECRET=replace-with-a-random-secret-of-at-least-32-characters
CLIENT_URL=http://localhost:5173
```

Generate a suitable JWT secret from the `backend` folder with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Collections and indexes are created by the backend when it connects to MongoDB. Seed the default service categories with:

```powershell
npm run seed:categories
```

### 2. Start the backend

From the `backend` folder:

```powershell
npm run dev
```

The API runs at `http://localhost:5000`. Check its health at `http://localhost:5000/api/v1/health`.

### 3. Start the frontend

Open another terminal at the project root:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`. The frontend API base URL is configured by `VITE_API_BASE_URL` in `frontend/.env`; the supplied example points to `http://localhost:5000/api/v1`.

## Optional configuration

### Create the first administrator

Public registration does not create administrators. To seed an admin account, set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `backend/.env`, then run this from the `backend` folder:

```powershell
npm run seed:admin
```

After the account is created, remove `ADMIN_PASSWORD` from the local environment file. Do not put credentials in the repository or share them in screenshots.

### Enable the AI assistant

The AI assistant is off by default and requires an API key from a compatible provider. Add the provider settings to `backend/.env`:

```env
AI_ENABLED=true
AI_PROVIDER=openai-compatible
AI_API_KEY=your-provider-key
AI_BASE_URL=https://your-provider-api-base
AI_MODEL=your-provider-model
```

Keep the key on the backend only. Never use a `VITE_` variable for it or commit it to Git. Follow [backend/docs/AI_SETUP_GUIDE.md](backend/docs/AI_SETUP_GUIDE.md) for details. If the AI provider is not configured, the rest of the application can run while AI endpoints report that the assistant is unavailable.

## Tests and quality checks

Run backend tests from `backend`:

```powershell
npm test
```

The full backend suite uses MongoDB and requires `TEST_MONGO_URI` to point to a disposable database whose name ends in `_test`. The test suite clears that test database. Never point it at your development or production database. Some AI tests use a local mock provider and do not require a paid AI API key.

Frontend production build and lint commands, from `frontend`:

```powershell
npm run build
npm run lint
```

## API overview

The versioned API base path is `/api/v1`. Main API areas include:

- `/auth` - registration, login, and current-account operations.
- `/categories` - public category browsing and admin category management.
- `/services` - public service discovery and role-specific service management.
- `/bookings` - customer booking operations and provider/admin workflows.
- `/reviews` - customer reviews and moderation workflows.
- `/notifications` - authenticated in-app notifications.
- `/admin` - administration and dashboard resources.
- `/ai` - assistant status, chat, and service recommendations.

For full endpoint contracts and PowerShell examples, see [backend/README.md](backend/README.md) and the module guides in [backend/docs](backend/docs/).

## Security and configuration notes

- Keep `backend/.env` and `frontend/.env` local. Both are excluded from Git.
- Set a unique, strong `JWT_SECRET`; do not reuse sample values in a deployed environment.
- Configure `CLIENT_URL` to match the frontend origin when changing local ports or deploying.
- Use HTTPS and a secret manager for deployed environments.
- The optional AI provider key belongs in a backend secret setting only.
- Do not use the test command with a real or important database.

## Current scope

Notifications are in-app. Payment processing, email delivery, SMS, and push notifications are not configured. Service prices are informational and the project does not process payments. AI functionality depends on a configured provider and its usage limits.

## License

No separate open-source license is currently specified in this repository. Contact the repository owner before reusing this project beyond its intended academic context.
