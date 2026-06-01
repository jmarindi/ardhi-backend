# Ardhi API Reference

Base URL: `https://api.ardhi.co.ke/api`  
All responses follow: `{ success, message?, data?, errors? }`  
Authentication: `Authorization: Bearer <accessToken>`

---

## AUTH  `/auth`

| Method | Endpoint | Auth | Body |
|--------|----------|------|------|
| POST | `/auth/register/buyer` | ❌ | `email, phone, password` |
| POST | `/auth/register/seller/individual` | ❌ | `email, phone, password, full_name, date_of_birth, national_id, current_location, permanent_address` |
| POST | `/auth/register/seller/company` | ❌ | `email, phone, password, company_name, telephone, official_address, official_email, contact_person, company_size, registration_number` + optional socials |
| POST | `/auth/login` | ❌ | `email_or_phone, password` |
| POST | `/auth/refresh` | ❌ | `refresh_token` |
| POST | `/auth/logout` | ❌ | `refresh_token` |
| POST | `/auth/password/request-reset` | ❌ | `email` |
| POST | `/auth/password/reset` | ❌ | `token, new_password` |

### Login response
```json
{
  "success": true,
  "data": {
    "user": { "id": "...", "email": "...", "role": "buyer", "subscription_tier": "free" },
    "profile": { ... },
    "tokens": { "accessToken": "...", "refreshToken": "..." }
  }
}
```

---

## USERS  `/users`

| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| GET  | `/users/me` | ✅ | Any | Get own profile + subscription |
| PUT  | `/users/me/individual` | ✅ | Seller individual | Update individual profile |
| PUT  | `/users/me/company` | ✅ | Seller company | Update company profile |
| POST | `/users/me/passport-photo` | ✅ | Seller individual | Upload passport photo (multipart `passport_photo`) |
| POST | `/users/me/company-logo` | ✅ | Seller company | Upload company logo (multipart `logo`) |
| PUT  | `/users/me/fcm-token` | ✅ | Any | Update Firebase push token |
| GET  | `/users/me/notifications` | ✅ | Any | Paginated notifications (`?page=1`) |
| PUT  | `/users/me/notifications/read` | ✅ | Any | Mark read (`{ "ids": ["..."] }` or empty body for all) |

### Admin endpoints (role: admin)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET  | `/users/admin/stats` | Platform stats dashboard |
| GET  | `/users/admin/users` | List users (`?role=&tier=&search=&page=`) |
| PUT  | `/users/admin/users/:id/suspend` | Suspend user (`{ "reason": "..." }`) |
| PUT  | `/users/admin/users/:id/activate` | Reactivate user |
| GET  | `/users/admin/audit-log` | Admin action log (`?page=`) |

---

## LISTINGS  `/listings`

### Public (no auth or optional auth)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/listings` | Optional | Browse listings. Free users see 50%, premium see 100% |
| GET | `/listings/:id` | Optional | Single listing detail |

#### Query filters (GET /listings)

| Param | Type | Free | Premium | Description |
|-------|------|------|---------|-------------|
| `county` | string | ✅ | ✅ | Filter by county (partial match) |
| `min_price` / `max_price` | number | ✅ | ✅ | Price in KES |
| `min_area` / `max_area` | number | ✅ | ✅ | Area in acres |
| `registry` | string | ✅ | ✅ | Land registry office |
| `date_from` / `date_to` | ISO date | ✅ | ✅ | Listing date range |
| `sort` | string | ✅ | ✅ | `newest`,`oldest`,`price_asc`,`price_desc`,`area_asc`,`area_desc` |
| `payment_plan` | string | ❌ | ✅ | `cash`,`installments`,`negotiable` |
| `electricity` | bool | ❌ | ✅ | Has electricity |
| `water` | bool | ❌ | ✅ | Has water |
| `min_interest` | number | ❌ | ✅ | Minimum interest count |
| `sort=most_interest` | — | ❌ | ✅ | Sort by interest count |
| `page` / `limit` | number | ✅ | ✅ | Pagination (max 50) |

### Authenticated listing routes

| Method | Endpoint | Role | Description |
|--------|----------|------|-------------|
| GET  | `/listings/my/all` | Seller | All own listings with full details |
| POST | `/listings` | Seller | Create listing (multipart: `photos[]`, `video` + JSON body) |
| POST | `/listings/:id/media` | Seller | Add more media to an existing listing |
| PUT  | `/listings/:id` | Seller | Edit listing fields |
| PUT  | `/listings/:id/sold` | Seller | Mark as sold |
| POST | `/listings/:id/interest` | Any | Toggle interest (saves/unsaves) |
| POST | `/listings/:id/rate` | Any | Rate listing `{ "stars": 1-5 }` |

#### Create listing body
```json
{
  "ownership_type": "owner",
  "boundary": [
    { "lat": -1.701, "lng": 36.782 },
    { "lat": -1.701, "lng": 36.785 },
    { "lat": -1.704, "lng": 36.785 },
    { "lat": -1.704, "lng": 36.782 }
  ],
  "county": "Kajiado",
  "sub_county": "Kajiado North",
  "ward": "Kitengela",
  "nearest_town": "Kitengela",
  "land_registry": "kajiado",
  "dist_tarmac_km": 0.3,
  "dist_town_km": 2.1,
  "dist_hospital_km": 3.5,
  "dist_public_school_km": 1.0,
  "dist_private_school_km": 2.0,
  "price_ksh": 2500000,
  "payment_plan": "cash",
  "has_electricity": true,
  "has_water": false,
  "extra_details": "Title deed available. Ideal for residential development."
}
```

#### Listing response (premium buyer gets full object)
```json
{
  "id": "...",
  "status": "live",
  "county": "Kajiado",
  "area_sqm": 8093.71,
  "area_acres": 2.0,
  "area_hectares": 0.8094,
  "price_ksh": 2500000,
  "payment_plan": "cash",
  "has_electricity": true,
  "has_water": false,
  "centroid_geojson": { "type": "Point", "coordinates": [36.7835, -1.7025] },
  "boundary_geojson": { "type": "Polygon", "coordinates": [[...]] },
  "photos": ["https://cdn.ardhi.co.ke/listings/..."],
  "video_url": null,
  "avg_rating": 4.0,
  "rating_count": 1,
  "interest_count": 3,
  "live_at": "2026-05-20T08:00:00Z",
  "expires_at": "2026-05-22T08:00:00Z"
}
```

---

## PAYMENTS  `/payments`

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/payments/mpesa/callback` | ❌ | Safaricom callback (internal use) |
| POST | `/payments/mpesa/subscribe` | ✅ | Initiate Mpesa premium subscription |
| POST | `/payments/mpesa/reactivate-listing` | ✅ Seller | Pay to reactivate an expired listing |
| GET  | `/payments/status/:id` | ✅ | Check payment status |
| GET  | `/payments/subscription` | ✅ | Current subscription details |
| GET  | `/payments/history` | ✅ | Payment history |

#### Mpesa subscribe body
```json
{
  "period": "monthly",
  "phone_number": "+254712345678"
}
```

#### Response (STK push sent)
```json
{
  "success": true,
  "data": {
    "payment_id": "...",
    "checkout_request_id": "ws_CO_...",
    "amount_ksh": 500,
    "message": "Check your phone for the Mpesa prompt"
  }
}
```

---

## ADMIN LISTINGS  `/admin/listings`

| Method | Endpoint | Role | Description |
|--------|----------|------|-------------|
| GET    | `/admin/listings` | admin | All listings (`?status=live&page=1`) |
| PUT    | `/admin/listings/:id/suspend` | admin | Suspend a listing |
| PUT    | `/admin/listings/:id/restore` | admin | Restore suspended listing |
| DELETE | `/admin/listings/:id` | admin | Permanently delete |

---

## Subscription pricing

| Plan | KES | USD |
|------|-----|-----|
| Monthly | 500 | $4 |
| Yearly | 4,500 | $35 |
| Listing reactivation | 100 | — |

---

## Error codes

| HTTP | Meaning |
|------|---------|
| 400 | Bad request / validation error |
| 401 | Missing or invalid token |
| 403 | Forbidden (wrong role or tier) |
| 404 | Resource not found |
| 409 | Conflict (duplicate email/phone) |
| 429 | Rate limited |
| 500 | Internal server error |
