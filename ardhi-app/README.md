# Ardhi — Kenya Land Marketplace

A full-stack backend for a land selling marketplace app targeting Kenya.
Think Amazon, but for land: sellers list plots, buyers browse and filter,
premium tiers unlock more features, and GPS polygon capture measures plots automatically.

## Stack
- **Runtime**: Node.js 20 + TypeScript
- **Framework**: Express.js
- **Database**: PostgreSQL 15 + PostGIS (spatial queries)
- **Cache / Queues**: Redis
- **Auth**: JWT (access + refresh tokens)
- **Storage**: AWS S3 / Google Cloud Storage (configurable)
- **Payments**: Mpesa Daraja API + PayPal REST
- **Email**: SendGrid
- **Push**: Firebase Cloud Messaging

## Project layout

```
ardhi-app/
├── backend/
│   ├── src/
│   │   ├── config/          # env, db, redis, storage, firebase
│   │   ├── controllers/     # request handlers
│   │   ├── middleware/      # auth, roles, validation, upload
│   │   ├── models/          # TypeScript interfaces + DB helpers
│   │   ├── routes/          # Express routers
│   │   ├── services/        # business logic
│   │   └── utils/           # helpers (geo, time, format)
│   ├── migrations/          # SQL migration files (run in order)
│   └── seeds/               # demo data
└── docs/
    └── api.md               # API reference
```

## Quick start

```bash
# 1. Install dependencies
cd backend && npm install

# 2. Copy env template and fill in values
cp .env.example .env

# 3. Run database migrations (requires psql)
npm run migrate

# 4. (Optional) Seed demo data
npm run seed

# 5. Start development server
npm run dev
```

## User roles

| Role | Description |
|------|-------------|
| `admin` | Full platform access, moderation, analytics |
| `seller_individual` | Individual land owner, can post listings |
| `seller_company` | Registered company, can post listings |
| `buyer_free` | Browse limited listings, no subscription |
| `buyer_premium` | Paid subscriber, full listing access |

## Listing lifecycle

1. Seller creates listing (free tier) → **draft**
2. Listing goes **live** (green badge) — visible for 48 hours
3. After 48 hours → **expired** (seller prompted to pay)
4. Seller pays monthly/yearly → listing goes **live** again (premium)
5. Seller marks as **sold** → removed from public view

## Premium tiers

| Feature | Free buyer | Premium buyer |
|---------|-----------|---------------|
| Listings visible | 50% (random half) | 100% |
| Photos per listing | 3 | All |
| Video | Locked | Unlocked |
| Land details | Basic | Full |
| Filters | Location, size, price, date | + payment plan, interest count |
| Interest count | Hidden | Visible |
