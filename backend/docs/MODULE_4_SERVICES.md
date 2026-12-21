# Module 4 – Service Management

Base URL: `/api/v1`. Response format is the same as earlier modules:
`{ success, message?, data?, pagination?, errors? }`.

## Data model – `Service`

| Field | Type | Who can write | Notes |
|---|---|---|---|
| `provider` | ObjectId → ProviderProfile | system | taken from the token, never from the body |
| `user` | ObjectId → User | system | the provider's login account (ownership checks) |
| `category` | ObjectId → ServiceCategory | provider | must exist, be **active** and be one of the provider's profile categories |
| `title` | String 3-100 | provider | unique per provider (case-insensitive) |
| `slug` | String | system | derived from `title`; unique per provider |
| `description` | String 10-2000 | provider | no `<` `>` |
| `basePrice` | Number 0.01-10,000,000, max 2 decimals | provider | must be a JSON number (strings/objects rejected) |
| `priceType` | `fixed` \| `hourly` \| `starting_from` | provider | default `fixed` |
| `estimatedDuration` | Integer minutes 5-10080 | provider | optional |
| `image` | http(s) URL ≤500 | provider | `""` clears it |
| `images` | up to 5 http(s) URLs | provider | additional images; `[]` clears; duplicates removed |
| `isActive` | Boolean | provider / admin | service status (active/inactive), default `true` (project convention is `isActive`, as in categories) |
| `createdAt`, `updatedAt` | Date | system | |

### Rules
* **Ownership:** provider endpoints query by `{ _id, user: <authenticated user> }`. Someone else's service returns **404** (its existence is not revealed) and can never be read, changed, toggled or deleted. `provider`, `providerId`, `user`, `slug`, `_id`, `createdAt`, `updatedAt` in a provider request body → **403**.
* **Public visibility policy** – a service is public only if ALL are true: service `isActive`; its category is active; its provider profile is `verified` by an admin and `isActive`. Pending, rejected and deactivated providers (and their services) never appear publicly. Provider availability (`isAvailable`) does **not** hide a service; use `?isAvailable=true` to filter. Hidden services return 404 on the public detail endpoint.
* Providers can create/manage services while still `pending` (so they can prepare them); services go live once verified.
* A category used by a service cannot be deleted (Module 2 delete-protection now also checks `Service.category`).
* A provider cannot remove a category from their profile while one of their services uses it (409) (small addition to `PUT /providers/me`).
* Public responses expose only safe provider data: `_id, businessName, profileImage, serviceAreas, experienceYears, isAvailable, averageRating, totalReviews` (no phone, email or user id).
* Deleting is a hard delete (provider or admin).

## Provider endpoints (token + `provider` role; a provider profile must exist)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| POST | `/providers/services` | `title`*, `description`*, `category`*, `basePrice`*, `priceType`, `estimatedDuration`, `image`, `images`, `isActive` | 201 `data.service` |
| GET | `/providers/services` | `page`, `limit`, `q`, `category`, `priceType`, `minPrice`, `maxPrice`, `isActive`, `sort` (`createdAt`,`-createdAt`,`basePrice`,`-basePrice`,`title`,`-title`) | 200 `data.services` + `pagination` |
| GET | `/providers/services/:id` | – | 200 `data.service` |
| PUT | `/providers/services/:id` | any create field (≥1) | 200 `data.service` |
| PATCH | `/providers/services/:id/status` | `{ "isActive": true\|false }` (strict boolean) | 200 `data.service` |
| DELETE | `/providers/services/:id` | – | 200 |

Errors: 400 validation / invalid category, 401, 403 (wrong role, forbidden field), 404 (no profile / not your service), 409 duplicate title.

## Public endpoints (no token)

| Method | Path | Query | Success |
|---|---|---|---|
| GET | `/services` | `page`, `limit` (≤50), `q` (title + description), `category`, `provider`, `serviceArea`, `minPrice`, `maxPrice`, `priceType`, `isAvailable`, `sort` | 200 `data.services` + `pagination` |
| GET | `/services/:id` | – | 200 `data.service` / 404 |

`sort`: `-createdAt` (default, newest), `createdAt`, `basePrice`, `-basePrice`, `averageRating`, `-averageRating` (provider rating; becomes meaningful once Module 6 fills ratings). Repeated query parameters (`?category=a&category=b`) and `minPrice > maxPrice` → 400.

## Admin endpoints (token + `admin` role)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| GET | `/admin/services` | `page`, `limit`, `q` (title, description **and provider business name**), `category`, `provider`, `priceType`, `minPrice`, `maxPrice`, `isActive`, `sort` | 200 (includes inactive and hidden services; provider + user + category populated) |
| GET | `/admin/services/:id` | – | 200 |
| PATCH | `/admin/services/:id/status` | `{ "isActive": true\|false }` | 200 |
| DELETE | `/admin/services/:id` | – | 200 |

## PowerShell – test every endpoint

Prerequisites: API running (`npm run dev`), `npm run seed:categories`, admin created (`npm run seed:admin`). PowerShell 7+ (on 5.1 wrap `Invoke-RestMethod` in try/catch).

```powershell
$base = "http://localhost:5000/api/v1"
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

# ---- Setup -----------------------------------------------------------------
$r = Call POST "/auth/register" @{ name="Ali Provider"; email="ali.m4@example.com"; password="Password123"; role="provider"; phone="03211234567" }
$providerToken = $r.data.token
$r = Call POST "/auth/register" @{ name="Bilal Provider"; email="bilal.m4@example.com"; password="Password123"; role="provider"; phone="03221234567" }
$otherProviderToken = $r.data.token
$r = Call POST "/auth/register" @{ name="Sara Customer"; email="sara.m4@example.com"; password="Password123"; role="customer" }
$customerToken = $r.data.token
$r = Call POST "/auth/login" @{ email = $env:ADMIN_EMAIL; password = $env:ADMIN_PASSWORD }
$adminToken = $r.data.token

$cats = (Call GET "/categories").data.categories
$catId = $cats[0]._id

# Provider profiles (Module 3) - services must use a category from the profile
$r = Call POST "/providers/profile" @{ businessName="Ali Plumbing Works"; serviceAreas=@("Rawalpindi","Islamabad"); categories=@($catId) } $providerToken
$providerProfileId = $r.data.provider._id
Call POST "/providers/profile" @{ businessName="Bilal Fixers"; serviceAreas=@("Lahore"); categories=@($catId) } $otherProviderToken | Out-Null

# ---- Provider: POST /providers/services -------------------------------------
$r = Call POST "/providers/services" @{
  title="Pipe Leak Repair"; description="Fix leaking pipes and taps quickly."; category=$catId
  basePrice=1500; priceType="fixed"; estimatedDuration=60
  image="https://example.com/main.png"; images=@("https://example.com/1.png","https://example.com/2.png")
} $providerToken
$serviceId = $r.data.service._id

Call POST "/providers/services" @{ title="Pipe Leak Repair"; description="Duplicate title test."; category=$catId; basePrice=1 } $providerToken   # 409
Call POST "/providers/services" @{ title="x"; description="short"; category="bad"; basePrice=-1 } $providerToken                                     # 400
Call POST "/providers/services" @{ title="Hax Service"; description="Customer tries to create."; category=$catId; basePrice=100 } $customerToken       # 403
Call POST "/providers/services" @{ title="Takeover Try"; description="Tries to set the owner."; category=$catId; basePrice=100; provider=$providerProfileId } $otherProviderToken   # 403

# ---- Provider: GET list / one -----------------------------------------------
Call GET "/providers/services" $null $providerToken
Call GET "/providers/services?q=pipe&sort=-basePrice&limit=5" $null $providerToken
Call GET "/providers/services/$serviceId" $null $providerToken
Call GET "/providers/services/$serviceId" $null $otherProviderToken     # 404 (not theirs)
Call GET "/providers/services/not-an-id" $null $providerToken           # 400

# ---- Provider: PUT / PATCH status / DELETE ----------------------------------
Call PUT "/providers/services/$serviceId" @{ basePrice=1800; priceType="starting_from"; estimatedDuration=90 } $providerToken
Call PUT "/providers/services/$serviceId" @{ basePrice=1 } $otherProviderToken       # 404
Call PUT "/providers/services/$serviceId" @{ slug="custom" } $providerToken          # 403
Call PATCH "/providers/services/$serviceId/status" @{ isActive=$false } $providerToken
Call PATCH "/providers/services/$serviceId/status" @{ isActive=$true } $providerToken
Call PATCH "/providers/services/$serviceId/status" @{ isActive="false" } $providerToken   # 400

# ---- Public (needs a VERIFIED provider) -------------------------------------
Call GET "/services"                       # service NOT listed yet: provider is pending
Call PATCH "/admin/providers/$providerProfileId/verification" @{ verificationStatus="verified" } $adminToken
Call GET "/services"
Call GET "/services/$serviceId"
Call GET "/services?category=$catId&minPrice=1000&maxPrice=5000&q=pipe"
Call GET "/services?serviceArea=islamabad&sort=basePrice&page=1&limit=10"
Call GET "/services?sort=-averageRating"
Call GET "/services?sort=-createdAt"
Call GET "/services?minPrice=500&maxPrice=100"   # 400

# ---- Admin ------------------------------------------------------------------
Call GET "/admin/services" $null $adminToken
Call GET "/admin/services?isActive=true&q=ali&sort=-basePrice" $null $adminToken
Call GET "/admin/services/$serviceId" $null $adminToken
Call GET "/admin/services" $null $providerToken      # 403
Call PATCH "/admin/services/$serviceId/status" @{ isActive=$false } $adminToken
Call GET "/services/$serviceId"                      # 404 (hidden)
Call PATCH "/admin/services/$serviceId/status" @{ isActive=$true } $adminToken
Call DELETE "/admin/services/$serviceId" $null $adminToken
Call GET "/admin/services/$serviceId" $null $adminToken   # 404

# ---- Provider delete (own) --------------------------------------------------
$r = Call POST "/providers/services" @{ title="Temp Service"; description="Created only to be deleted."; category=$catId; basePrice=100 } $providerToken
Call DELETE "/providers/services/$($r.data.service._id)" $null $providerToken
```

## Automated tests
```powershell
cd backend
npm test        # uses database "fixit_test" (wiped each run); override with TEST_MONGO_URI (name must end in _test)
```
`tests/service.test.js` covers Module 4; `auth`, `category` and `provider` suites guard Modules 1-3.
