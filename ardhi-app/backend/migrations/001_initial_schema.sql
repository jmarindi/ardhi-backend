-- =============================================================================
-- ARDHI LAND MARKETPLACE — FULL DATABASE SCHEMA
-- PostgreSQL 15 + PostGIS
-- Run: psql -U ardhi_user -d ardhi_db -f 001_initial_schema.sql

-- =============================================================================
-- ENUMS
-- =============================================================================

CREATE TYPE user_role AS ENUM (
  'admin',
  'seller_individual',
  'seller_company',
  'buyer'
);

CREATE TYPE subscription_tier AS ENUM (
  'free',
  'premium'
);

CREATE TYPE subscription_period AS ENUM (
  'monthly',
  'yearly'
);

CREATE TYPE payment_provider AS ENUM (
  'mpesa',
  'paypal',
  'manual'  -- admin override
);

CREATE TYPE payment_status AS ENUM (
  'pending',
  'completed',
  'failed',
  'refunded'
);

CREATE TYPE listing_status AS ENUM (
  'draft',
  'live',
  'expired',
  'sold',
  'suspended'  -- admin action
);

CREATE TYPE ownership_type AS ENUM (
  'owner',
  'agent'   -- selling on behalf of owner
);

CREATE TYPE payment_plan AS ENUM (
  'cash',
  'installments',
  'negotiable'
);

CREATE TYPE company_size AS ENUM (
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '500+'
);

CREATE TYPE land_registry AS ENUM (
  'nairobi',
  'mombasa',
  'kisumu',
  'nakuru',
  'eldoret',
  'thika',
  'machakos',
  'kajiado',
  'kiambu',
  'murang_a',
  'nyeri',
  'meru',
  'embu',
  'garissa',
  'malindi',
  'other'
);

CREATE TYPE notification_type AS ENUM (
  'listing_live',
  'listing_expired',
  'listing_interest',
  'payment_success',
  'payment_failed',
  'subscription_expiring',
  'subscription_expired',
  'account_approved',
  'account_suspended',
  'system'
);

-- =============================================================================
-- CORE USER TABLES
-- =============================================================================

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email             VARCHAR(255) UNIQUE NOT NULL,
  phone             VARCHAR(20) UNIQUE NOT NULL,
  password_hash     VARCHAR(255) NOT NULL,
  role              user_role NOT NULL DEFAULT 'buyer',
  subscription_tier subscription_tier NOT NULL DEFAULT 'free',
  subscription_expires_at TIMESTAMPTZ,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  is_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified_at TIMESTAMPTZ,
  phone_verified_at TIMESTAMPTZ,
  fcm_token         TEXT,               -- Firebase push token
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Individual seller profile
CREATE TABLE individual_profiles (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id           UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name         VARCHAR(255) NOT NULL,
  date_of_birth     DATE NOT NULL,
  national_id       VARCHAR(20) UNIQUE NOT NULL,
  current_location  VARCHAR(255) NOT NULL,
  permanent_address TEXT NOT NULL,
  passport_photo_url TEXT,               -- optional
  id_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Company seller profile
CREATE TABLE company_profiles (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id               UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_name          VARCHAR(255) NOT NULL,
  logo_url              TEXT,
  telephone             VARCHAR(20) NOT NULL,
  official_address      TEXT NOT NULL,
  official_email        VARCHAR(255) NOT NULL,
  official_website      VARCHAR(512),
  tiktok_url            VARCHAR(512),
  twitter_url           VARCHAR(512),
  instagram_url         VARCHAR(512),
  facebook_url          VARCHAR(512),
  whatsapp_number       VARCHAR(20),
  contact_person        VARCHAR(255) NOT NULL,
  company_size          company_size NOT NULL,
  registration_number   VARCHAR(100) UNIQUE NOT NULL,
  about                 TEXT,
  is_verified           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Admin profile (extends users)
CREATE TABLE admin_profiles (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name     VARCHAR(255) NOT NULL,
  department    VARCHAR(100),
  permissions   JSONB NOT NULL DEFAULT '[]',  -- granular permission list
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- AUTH TOKENS
-- =============================================================================

CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) UNIQUE NOT NULL,
  device_info TEXT,
  ip_address  INET,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE email_verifications (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       VARCHAR(255) UNIQUE NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE password_resets (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) UNIQUE NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- LAND LISTINGS
-- =============================================================================

CREATE TABLE listings (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Status & visibility
  status                listing_status NOT NULL DEFAULT 'draft',
  is_premium_listing    BOOLEAN NOT NULL DEFAULT FALSE,
  live_at               TIMESTAMPTZ,
  expires_at            TIMESTAMPTZ,    -- set to live_at + 48h for free tier
  sold_at               TIMESTAMPTZ,

  -- Ownership
  ownership_type        ownership_type NOT NULL,
  owner_name            VARCHAR(255),   -- if selling on behalf
  owner_phone           VARCHAR(20),    -- if selling on behalf

  -- Location (PostGIS)
  boundary              GEOMETRY(POLYGON, 4326),   -- GPS polygon drawn by seller
  centroid              GEOMETRY(POINT, 4326),     -- auto-calculated centre
  area_sqm              NUMERIC(14,2),             -- auto-calculated
  area_acres            NUMERIC(14,4),
  area_hectares         NUMERIC(14,4),
  county                VARCHAR(100),
  sub_county            VARCHAR(100),
  ward                  VARCHAR(100),
  nearest_town          VARCHAR(255),
  land_registry         land_registry NOT NULL,

  -- Distances (km)
  dist_tarmac_km        NUMERIC(6,2),
  dist_town_km          NUMERIC(6,2),
  dist_hospital_km      NUMERIC(6,2),
  dist_public_school_km NUMERIC(6,2),
  dist_private_school_km NUMERIC(6,2),

  -- Pricing
  price_ksh             BIGINT NOT NULL,
  payment_plan          payment_plan NOT NULL DEFAULT 'cash',
  installment_details   TEXT,

  -- Amenities (bitfield via booleans for simplicity)
  has_electricity       BOOLEAN NOT NULL DEFAULT FALSE,
  has_water             BOOLEAN NOT NULL DEFAULT FALSE,

  -- Extras
  extra_details         VARCHAR(300),

  -- Stats
  view_count            INTEGER NOT NULL DEFAULT 0,
  interest_count        INTEGER NOT NULL DEFAULT 0,

  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Listing media (photos + video)
CREATE TABLE listing_media (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id    UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  media_type    VARCHAR(10) NOT NULL CHECK (media_type IN ('photo', 'video')),
  url           TEXT NOT NULL,
  thumbnail_url TEXT,           -- for video
  file_size_mb  NUMERIC(6,2),
  sort_order    SMALLINT NOT NULL DEFAULT 0,
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Buyer interest (saves / bookmarks)
CREATE TABLE listing_interests (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, user_id)
);

-- Star ratings
CREATE TABLE listing_ratings (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stars       SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, user_id)
);

-- Listing audit trail
CREATE TABLE listing_history (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id   UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  changed_by   UUID REFERENCES users(id),
  action       VARCHAR(50) NOT NULL,   -- created, published, expired, sold, edited, suspended
  old_status   listing_status,
  new_status   listing_status,
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- PAYMENTS & SUBSCRIPTIONS
-- =============================================================================

CREATE TABLE subscriptions (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id           UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier              subscription_tier NOT NULL DEFAULT 'free',
  period            subscription_period,
  started_at        TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ,
  auto_renew        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payments (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id            UUID REFERENCES listings(id) ON DELETE SET NULL,  -- null = subscription payment
  subscription_id       UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  provider              payment_provider NOT NULL,
  provider_reference    VARCHAR(255),   -- Mpesa receipt / PayPal order id
  amount_ksh            NUMERIC(12,2),
  amount_usd            NUMERIC(10,2),
  currency              VARCHAR(3) NOT NULL DEFAULT 'KES',
  status                payment_status NOT NULL DEFAULT 'pending',
  period                subscription_period,
  metadata              JSONB,          -- provider-specific raw response
  completed_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mpesa STK push tracking
CREATE TABLE mpesa_transactions (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  payment_id            UUID REFERENCES payments(id) ON DELETE CASCADE,
  checkout_request_id   VARCHAR(255) UNIQUE NOT NULL,
  merchant_request_id   VARCHAR(255),
  phone_number          VARCHAR(20) NOT NULL,
  amount                NUMERIC(12,2) NOT NULL,
  status                VARCHAR(20) NOT NULL DEFAULT 'pending',   -- pending | success | failed
  result_code           VARCHAR(10),
  result_desc           TEXT,
  mpesa_receipt         VARCHAR(50),
  transaction_date      TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- NOTIFICATIONS
-- =============================================================================

CREATE TABLE notifications (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          notification_type NOT NULL,
  title         VARCHAR(255) NOT NULL,
  body          TEXT NOT NULL,
  data          JSONB,               -- extra payload (listing_id, payment_id…)
  is_read       BOOLEAN NOT NULL DEFAULT FALSE,
  sent_push     BOOLEAN NOT NULL DEFAULT FALSE,
  sent_email    BOOLEAN NOT NULL DEFAULT FALSE,
  read_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- ADMIN / MODERATION
-- =============================================================================

CREATE TABLE moderation_flags (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id    UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  reported_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  reason        VARCHAR(255) NOT NULL,
  details       TEXT,
  resolved      BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_audit_log (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action      VARCHAR(100) NOT NULL,
  target_type VARCHAR(50),   -- 'user' | 'listing' | 'payment' | 'system'
  target_id   UUID,
  before_data JSONB,
  after_data  JSONB,
  ip_address  INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- INDEXES
-- =============================================================================

-- Users
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_phone ON users(phone);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_subscription ON users(subscription_tier, subscription_expires_at);

-- Individual profiles
CREATE INDEX idx_individual_national_id ON individual_profiles(national_id);

-- Company profiles
CREATE INDEX idx_company_reg ON company_profiles(registration_number);

-- Listings — frequently filtered columns
CREATE INDEX idx_listings_seller ON listings(seller_id);
CREATE INDEX idx_listings_status ON listings(status);
CREATE INDEX idx_listings_expires ON listings(expires_at) WHERE status = 'live';
CREATE INDEX idx_listings_price ON listings(price_ksh);
CREATE INDEX idx_listings_county ON listings(county);
CREATE INDEX idx_listings_area ON listings(area_acres);
CREATE INDEX idx_listings_payment_plan ON listings(payment_plan);
CREATE INDEX idx_listings_created ON listings(created_at DESC);
CREATE INDEX idx_listings_interest ON listings(interest_count DESC);

-- PostGIS spatial index
CREATE INDEX idx_listings_boundary ON listings USING GIST(boundary);
CREATE INDEX idx_listings_centroid ON listings USING GIST(centroid);

-- Full-text search on county + town
CREATE INDEX idx_listings_fts ON listings USING GIN(
  to_tsvector('english', COALESCE(county,'') || ' ' || COALESCE(nearest_town,'') || ' ' || COALESCE(ward,''))
);

-- Media
CREATE INDEX idx_media_listing ON listing_media(listing_id, sort_order);

-- Interests
CREATE INDEX idx_interests_listing ON listing_interests(listing_id);
CREATE INDEX idx_interests_user ON listing_interests(user_id);

-- Ratings
CREATE INDEX idx_ratings_listing ON listing_ratings(listing_id);

-- Payments
CREATE INDEX idx_payments_user ON payments(user_id);
CREATE INDEX idx_payments_status ON payments(status);

-- Notifications
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- Refresh tokens
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens(token_hash);

-- =============================================================================
-- TRIGGERS — auto-update updated_at
-- =============================================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_individual_profiles_updated BEFORE UPDATE ON individual_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_company_profiles_updated BEFORE UPDATE ON company_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_admin_profiles_updated BEFORE UPDATE ON admin_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_listings_updated BEFORE UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_subscriptions_updated BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_payments_updated BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_mpesa_updated BEFORE UPDATE ON mpesa_transactions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_ratings_updated BEFORE UPDATE ON listing_ratings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- TRIGGER — auto-calculate centroid + areas from polygon
-- =============================================================================

CREATE OR REPLACE FUNCTION calculate_listing_geo()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.boundary IS NOT NULL THEN
    -- Centroid
    NEW.centroid = ST_Centroid(NEW.boundary);
    -- Area in square metres (transform to a metric CRS: EPSG 32737 covers Kenya)
    NEW.area_sqm = ROUND(ST_Area(ST_Transform(NEW.boundary, 32737))::NUMERIC, 2);
    NEW.area_acres    = ROUND((NEW.area_sqm / 4046.8564224)::NUMERIC, 4);
    NEW.area_hectares = ROUND((NEW.area_sqm / 10000)::NUMERIC, 4);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_listing_geo
  BEFORE INSERT OR UPDATE OF boundary ON listings
  FOR EACH ROW EXECUTE FUNCTION calculate_listing_geo();

-- =============================================================================
-- TRIGGER — log listing status changes to history
-- =============================================================================

CREATE OR REPLACE FUNCTION log_listing_status()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO listing_history(listing_id, action, old_status, new_status)
    VALUES (NEW.id,
      CASE NEW.status
        WHEN 'live'      THEN 'published'
        WHEN 'expired'   THEN 'expired'
        WHEN 'sold'      THEN 'sold'
        WHEN 'suspended' THEN 'suspended'
        ELSE 'status_changed'
      END,
      OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_listing_status_log AFTER UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION log_listing_status();

-- =============================================================================
-- TRIGGER — keep interest_count denormalised on listings
-- =============================================================================

CREATE OR REPLACE FUNCTION sync_interest_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE listings SET interest_count = interest_count + 1 WHERE id = NEW.listing_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE listings SET interest_count = GREATEST(interest_count - 1, 0) WHERE id = OLD.listing_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sync_interest AFTER INSERT OR DELETE ON listing_interests
  FOR EACH ROW EXECUTE FUNCTION sync_interest_count();

-- =============================================================================
-- VIEWS
-- =============================================================================

-- Public listing view (what free users see)
CREATE OR REPLACE VIEW v_listings_public AS
SELECT
  l.id,
  l.status,
  l.ownership_type,
  l.county,
  l.sub_county,
  l.ward,
  l.nearest_town,
  l.land_registry,
  l.area_sqm,
  l.area_acres,
  l.area_hectares,
  l.price_ksh,
  l.payment_plan,
  l.has_electricity,
  l.has_water,
  l.dist_tarmac_km,
  l.dist_town_km,
  l.dist_hospital_km,
  l.dist_public_school_km,
  l.dist_private_school_km,
  l.view_count,
  l.interest_count,
  l.live_at,
  l.expires_at,
  l.created_at,
  ST_AsGeoJSON(l.boundary)::jsonb  AS boundary_geojson,
  ST_AsGeoJSON(l.centroid)::jsonb  AS centroid_geojson,
  -- Average rating
  COALESCE(AVG(r.stars), 0)::NUMERIC(3,1) AS avg_rating,
  COUNT(DISTINCT r.id)              AS rating_count,
  -- First 3 photos only (free tier)
  ARRAY(
    SELECT url FROM listing_media
    WHERE listing_id = l.id AND media_type = 'photo'
    ORDER BY sort_order LIMIT 3
  ) AS photos
FROM listings l
LEFT JOIN listing_ratings r ON r.listing_id = l.id
WHERE l.status = 'live'
GROUP BY l.id;

-- Premium listing view (all details)
CREATE OR REPLACE VIEW v_listings_premium AS
SELECT
  l.*,
  ST_AsGeoJSON(l.boundary)::jsonb  AS boundary_geojson,
  ST_AsGeoJSON(l.centroid)::jsonb  AS centroid_geojson,
  COALESCE(AVG(r.stars), 0)::NUMERIC(3,1) AS avg_rating,
  COUNT(DISTINCT r.id)              AS rating_count,
  ARRAY(
    SELECT url FROM listing_media
    WHERE listing_id = l.id AND media_type = 'photo'
    ORDER BY sort_order
  ) AS photos,
  (SELECT url FROM listing_media
   WHERE listing_id = l.id AND media_type = 'video'
   LIMIT 1) AS video_url
FROM listings l
LEFT JOIN listing_ratings r ON r.listing_id = l.id
WHERE l.status = 'live'
GROUP BY l.id;

-- Admin analytics view
CREATE OR REPLACE VIEW v_admin_stats AS
SELECT
  (SELECT COUNT(*) FROM users WHERE role != 'admin')       AS total_users,
  (SELECT COUNT(*) FROM users WHERE subscription_tier = 'premium') AS premium_users,
  (SELECT COUNT(*) FROM listings WHERE status = 'live')    AS live_listings,
  (SELECT COUNT(*) FROM listings WHERE status = 'expired') AS expired_listings,
  (SELECT COUNT(*) FROM listings WHERE status = 'sold')    AS sold_listings,
  (SELECT COUNT(*) FROM listings WHERE created_at > NOW() - INTERVAL '30 days') AS listings_this_month,
  (SELECT COALESCE(SUM(amount_ksh),0) FROM payments WHERE status = 'completed') AS total_revenue_ksh,
  (SELECT COUNT(*) FROM payments WHERE status = 'completed' AND created_at > NOW() - INTERVAL '30 days') AS payments_this_month;
