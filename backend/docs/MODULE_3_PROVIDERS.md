# Module 3 – Provider Management

Base URL: `/api/v1`. All responses follow the existing format:
`{ success, message?, data?, pagination?, errors? }`.

## Data model – `ProviderProfile`

| Field | Type | Who can write | Notes |
|---|---|---|---|
| `user` | ObjectId → User | system | unique → one profile per provider |
| `businessName` | String 2-100 | provider | required |
| `bio` | String ≤1000 | provider | `""` clears it |
| `phone` | String | provider | defaults to the phone given at registration |
| `profileImage` | http(s) URL ≤500 | provider | `""` clears it |
| `serviceAreas` | [String] 1-10 items, 2-60 chars each | provider | case-insensitive de-duplication |
| `categories` | [ObjectId → ServiceCategory] 1-10 | provider | must exist AND be active; de-duplicated |
| `experienceYears` | Number 0-60 | provider | default 0 |
| `isAvailable` | Boolean | provider | default `true` |
| `verificationStatus` | `pending` \| `verified` \| `rejected` | **admin only** | default `pending` |
| `verificationNote` | String ≤500 | **admin only** | reason (required when rejecting) |
| `verifiedAt` | Date | **admin only** | set when verified |
| `isActive` | Boolean | **admin only** | account status (mirrors `User.isActive`) |
| `averageRating`, `totalReviews` | Number | system (Module 6) | read-only, default 0 |
| `createdAt`, `updatedAt` | Date | system | |

Security notes
* Provider endpoints always look up the profile by the **authenticated user's id**; there is no provider-facing route that takes a profile id, so one provider can never read another's private profile.
* Sending `verificationStatus`, `verificationNote`, `verifiedAt`, `isActive`, `averageRating`, `totalReviews`, `user` or `role` on provider endpoints returns **403** (not silently ignored).
* Deactivating a provider sets `User.isActive = false` too, so the existing `protect` middleware immediately blocks their token (403 "This account has been deactivated").
* A category that is referenced by a provider profile can no longer be deleted (Module 2 already checks `ProviderProfile.categories`; it can only be deactivated).
* Verification status is never changed automatically when a provider edits their profile. Admins can move a provider between `verified` and `rejected` at any time.

> Module 4 note: `PUT /providers/me` returns 409 if you try to remove a category that one of your services uses.

## Provider endpoints (token + `provider` role)

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/providers/profile` | `businessName`*, `serviceAreas`*, `categories`*, `bio`, `phone`, `profileImage`, `experienceYears`, `isAvailable` | 201 `data.provider` |
| GET | `/providers/me` | – | 200 `data.provider` |
| PUT | `/providers/me` | any of the fields above (≥1) | 200 `data.provider` |
| PATCH | `/providers/me/availability` | `{ "isAvailable": true\|false }` (strict boolean) | 200 `data.provider` |

Errors: 400 validation, 401 no/invalid token, 403 wrong role / forbidden field / deactivated, 404 no profile yet, 409 profile already exists.

## Admin endpoints (token + `admin` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| GET | `/admin/providers` | `page`, `limit` (≤50), `q`, `verificationStatus`, `isAvailable`, `isActive`, `category`, `sort` | 200 `data.providers` + `pagination` |
| GET | `/admin/providers/:id` | – | 200 `data.provider` (owner + categories populated) |
| PATCH | `/admin/providers/:id/verification` | `{ "verificationStatus": "verified"\|"rejected", "note": "..." }` (`note` required when rejecting) | 200 |
| PATCH | `/admin/providers/:id/status` | `{ "isActive": true\|false }` (strict boolean) | 200 |

`q` searches business name, service areas, phone, and the owner's name/email (case-insensitive, regex-escaped).
`sort`: `createdAt`, `-createdAt` (default), `businessName`, `-businessName`, `averageRating`, `-averageRating`, `experienceYears`, `-experienceYears`.
`:id` is the **provider profile** `_id` (not the user id). Invalid id → 400, unknown → 404.

## PowerShell – test every endpoint

Prerequisites: API running (`npm run dev`), at least one category (`npm run seed:categories`), and an admin account (`npm run seed:admin`, uses `ADMIN_*` from `.env`).

```powershell
$base = "http://localhost:5000/api/v1"

# Helper: sends JSON, prints status + body for BOTH success and error responses
function Call($method, $path, $body = $null, $token = $null) {
  $headers = @{}
  if ($token) { $headers["Authorization"] = "Bearer $token" }
  $params = @{ Method = $method; Uri = "$base$path"; Headers = $headers; ContentType = "application/json"; SkipHttpErrorCheck = $true; StatusCodeVariable = "code" }
  if ($body) { $params.Body = ($body | ConvertTo-Json -Depth 6) }
  $res = Invoke-RestMethod @params
  Write-Host "HTTP $code" -ForegroundColor Cyan
  $res | ConvertTo-Json -Depth 8
  return $res
}
# (SkipHttpErrorCheck needs PowerShell 7+. On Windows PowerShell 5.1 use try/catch around Invoke-RestMethod.)
```

### 0. Setup – accounts and a category id
```powershell
# Register a provider (phone is mandatory for providers)
$r = Call POST "/auth/register" @{ name="Ali Provider"; email="ali.provider@example.com"; password="Password123"; role="provider"; phone="03211234567" }
$providerToken = $r.data.token

# Register a customer
$r = Call POST "/auth/register" @{ name="Sara Customer"; email="sara.customer@example.com"; password="Password123"; role="customer" }
$customerToken = $r.data.token

# Log in as admin (use the ADMIN_EMAIL / ADMIN_PASSWORD you put in .env)
$r = Call POST "/auth/login" @{ email = $env:ADMIN_EMAIL; password = $env:ADMIN_PASSWORD }
$adminToken = $r.data.token

# Pick an active category
$r = Call GET "/categories"
$catId = $r.data.categories[0]._id
```

### 1. POST /providers/profile
```powershell
$r = Call POST "/providers/profile" @{
  businessName = "Ali Plumbing Works"; bio = "Fast and reliable plumbing."; phone = "03211234567"
  profileImage = "https://example.com/ali.png"; serviceAreas = @("Rawalpindi","Islamabad")
  categories = @($catId); experienceYears = 5
} $providerToken
$providerId = $r.data.provider._id

# Duplicate -> 409
Call POST "/providers/profile" @{ businessName="Again"; serviceAreas=@("Rawalpindi"); categories=@($catId) } $providerToken
# Invalid input -> 400
Call POST "/providers/profile" @{ businessName="A"; serviceAreas=@(); categories=@("bad") } $providerToken
# Customer -> 403, no token -> 401
Call POST "/providers/profile" @{ businessName="Nope"; serviceAreas=@("X1"); categories=@($catId) } $customerToken
Call POST "/providers/profile" @{ businessName="Nope" }
# Trying to self-verify -> 403
Call POST "/providers/profile" @{ businessName="Hack"; serviceAreas=@("X1"); categories=@($catId); verificationStatus="verified" } $providerToken
```

### 2. GET /providers/me
```powershell
Call GET "/providers/me" $null $providerToken
Call GET "/providers/me" $null $customerToken   # 403
```

### 3. PUT /providers/me
```powershell
Call PUT "/providers/me" @{ businessName="Ali & Sons Plumbing"; experienceYears=8; bio="" } $providerToken
Call PUT "/providers/me" @{ verificationStatus="verified" } $providerToken   # 403
Call PUT "/providers/me" @{ isActive=$false } $providerToken                 # 403
Call PUT "/providers/me" @{} $providerToken                                  # 400
```

### 4. PATCH /providers/me/availability
```powershell
Call PATCH "/providers/me/availability" @{ isAvailable = $false } $providerToken
Call PATCH "/providers/me/availability" @{ isAvailable = "false" } $providerToken   # 400 (must be a real boolean)
```

### 5. GET /admin/providers (list, filter, search)
```powershell
Call GET "/admin/providers" $null $adminToken
Call GET "/admin/providers?verificationStatus=pending" $null $adminToken
Call GET "/admin/providers?isAvailable=false" $null $adminToken
Call GET "/admin/providers?isActive=true&category=$catId" $null $adminToken
Call GET "/admin/providers?q=plumbing&sort=-createdAt&page=1&limit=10" $null $adminToken
Call GET "/admin/providers" $null $providerToken   # 403
```

### 6. GET /admin/providers/:id
```powershell
Call GET "/admin/providers/$providerId" $null $adminToken
Call GET "/admin/providers/not-an-id" $null $adminToken            # 400
Call GET "/admin/providers/64b7f0f0f0f0f0f0f0f0f0f0" $null $adminToken   # 404
```

### 7. PATCH /admin/providers/:id/verification
```powershell
Call PATCH "/admin/providers/$providerId/verification" @{ verificationStatus="rejected" } $adminToken                       # 400 (reason needed)
Call PATCH "/admin/providers/$providerId/verification" @{ verificationStatus="rejected"; note="Documents unclear" } $adminToken
Call PATCH "/admin/providers/$providerId/verification" @{ verificationStatus="verified" } $adminToken
Call GET "/providers/me" $null $providerToken   # provider can see the outcome
```

### 8. PATCH /admin/providers/:id/status
```powershell
Call PATCH "/admin/providers/$providerId/status" @{ isActive = $false } $adminToken
Call GET "/providers/me" $null $providerToken      # 403 account deactivated
Call PATCH "/admin/providers/$providerId/status" @{ isActive = $true } $adminToken
Call GET "/providers/me" $null $providerToken      # 200 again
```

## Automated tests

```powershell
cd backend
# Uses database "fixit_test" on local MongoDB by default (wiped on every run!)
npm test
# or choose another database (name MUST end with _test)
$env:TEST_MONGO_URI = "mongodb://127.0.0.1:27017/fixit_test"; npm test
```
Suites: `tests/auth.test.js` (Module 1 regression), `tests/category.test.js` (Module 2 regression + category/provider link), `tests/provider.test.js` (Module 3). No extra dependencies (Node's built-in test runner). A throw-away `JWT_SECRET` is generated automatically if none is set.
