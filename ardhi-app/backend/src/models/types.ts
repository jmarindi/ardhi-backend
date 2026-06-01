// =============================================================================
// ARDHI — Core TypeScript Types
// =============================================================================

export type UserRole = 'admin' | 'seller_individual' | 'seller_company' | 'buyer';
export type SubscriptionTier = 'free' | 'premium';
export type SubscriptionPeriod = 'monthly' | 'yearly';
export type PaymentProvider = 'mpesa' | 'paypal' | 'manual';
export type PaymentStatus = 'pending' | 'completed' | 'failed' | 'refunded';
export type ListingStatus = 'draft' | 'live' | 'expired' | 'sold' | 'suspended';
export type OwnershipType = 'owner' | 'agent';
export type PaymentPlan = 'cash' | 'installments' | 'negotiable';
export type CompanySize = '1-10' | '11-50' | '51-200' | '201-500' | '500+';
export type LandRegistry =
  | 'nairobi' | 'mombasa' | 'kisumu' | 'nakuru' | 'eldoret'
  | 'thika' | 'machakos' | 'kajiado' | 'kiambu' | 'murang_a'
  | 'nyeri' | 'meru' | 'embu' | 'garissa' | 'malindi' | 'other';

// ─── User ────────────────────────────────────────────────────────────────────

export interface User {
  id: string;
  email: string;
  phone: string;
  password_hash: string;
  role: UserRole;
  subscription_tier: SubscriptionTier;
  subscription_expires_at?: Date;
  is_active: boolean;
  is_verified: boolean;
  email_verified_at?: Date;
  phone_verified_at?: Date;
  fcm_token?: string;
  last_login_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface SafeUser extends Omit<User, 'password_hash'> {}

export interface IndividualProfile {
  id: string;
  user_id: string;
  full_name: string;
  date_of_birth: Date;
  national_id: string;
  current_location: string;
  permanent_address: string;
  passport_photo_url?: string;
  id_verified: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface CompanyProfile {
  id: string;
  user_id: string;
  company_name: string;
  logo_url?: string;
  telephone: string;
  official_address: string;
  official_email: string;
  official_website?: string;
  tiktok_url?: string;
  twitter_url?: string;
  instagram_url?: string;
  facebook_url?: string;
  whatsapp_number?: string;
  contact_person: string;
  company_size: CompanySize;
  registration_number: string;
  about?: string;
  is_verified: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface AdminProfile {
  id: string;
  user_id: string;
  full_name: string;
  department?: string;
  permissions: string[];
  created_at: Date;
  updated_at: Date;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface JWTPayload {
  sub: string;         // user id
  role: UserRole;
  tier: SubscriptionTier;
  iat?: number;
  exp?: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: SafeUser;
  profile: IndividualProfile | CompanyProfile | AdminProfile | null;
  tokens: TokenPair;
}

// ─── Listings ─────────────────────────────────────────────────────────────────

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Listing {
  id: string;
  seller_id: string;
  status: ListingStatus;
  is_premium_listing: boolean;
  live_at?: Date;
  expires_at?: Date;
  sold_at?: Date;
  ownership_type: OwnershipType;
  owner_name?: string;
  owner_phone?: string;
  boundary_geojson?: object;
  centroid_geojson?: object;
  area_sqm?: number;
  area_acres?: number;
  area_hectares?: number;
  county?: string;
  sub_county?: string;
  ward?: string;
  nearest_town?: string;
  land_registry: LandRegistry;
  dist_tarmac_km?: number;
  dist_town_km?: number;
  dist_hospital_km?: number;
  dist_public_school_km?: number;
  dist_private_school_km?: number;
  price_ksh: number;
  payment_plan: PaymentPlan;
  installment_details?: string;
  has_electricity: boolean;
  has_water: boolean;
  extra_details?: string;
  view_count: number;
  interest_count: number;
  created_at: Date;
  updated_at: Date;
  // Joined fields
  photos?: string[];
  video_url?: string;
  avg_rating?: number;
  rating_count?: number;
}

export interface ListingMedia {
  id: string;
  listing_id: string;
  media_type: 'photo' | 'video';
  url: string;
  thumbnail_url?: string;
  file_size_mb?: number;
  sort_order: number;
  uploaded_at: Date;
}

export interface CreateListingInput {
  ownership_type: OwnershipType;
  owner_name?: string;
  owner_phone?: string;
  boundary: GeoPoint[];         // array of lat/lng points from the mobile app
  county?: string;
  sub_county?: string;
  ward?: string;
  nearest_town?: string;
  land_registry: LandRegistry;
  dist_tarmac_km?: number;
  dist_town_km?: number;
  dist_hospital_km?: number;
  dist_public_school_km?: number;
  dist_private_school_km?: number;
  price_ksh: number;
  payment_plan: PaymentPlan;
  installment_details?: string;
  has_electricity: boolean;
  has_water: boolean;
  extra_details?: string;
}

export interface ListingFilters {
  county?: string;
  min_price?: number;
  max_price?: number;
  min_area_acres?: number;
  max_area_acres?: number;
  payment_plan?: PaymentPlan;
  has_electricity?: boolean;
  has_water?: boolean;
  land_registry?: LandRegistry;
  date_from?: string;
  date_to?: string;
  // premium-only
  min_interest?: number;
  page?: number;
  limit?: number;
  sort?: 'price_asc' | 'price_desc' | 'newest' | 'oldest' | 'area_asc' | 'area_desc' | 'most_interest';
}

// ─── Payments ─────────────────────────────────────────────────────────────────

export interface Payment {
  id: string;
  user_id: string;
  listing_id?: string;
  subscription_id?: string;
  provider: PaymentProvider;
  provider_reference?: string;
  amount_ksh?: number;
  amount_usd?: number;
  currency: string;
  status: PaymentStatus;
  period?: SubscriptionPeriod;
  metadata?: Record<string, unknown>;
  completed_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface MpesaStkPushRequest {
  phone_number: string;
  amount: number;
  account_reference: string;
  transaction_desc: string;
}

export interface MpesaCallbackBody {
  Body: {
    stkCallback: {
      MerchantRequestID: string;
      CheckoutRequestID: string;
      ResultCode: number;
      ResultDesc: string;
      CallbackMetadata?: {
        Item: Array<{ Name: string; Value: string | number }>;
      };
    };
  };
}

// ─── Subscriptions ────────────────────────────────────────────────────────────

export interface Subscription {
  id: string;
  user_id: string;
  tier: SubscriptionTier;
  period?: SubscriptionPeriod;
  started_at?: Date;
  expires_at?: Date;
  auto_renew: boolean;
  created_at: Date;
  updated_at: Date;
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  is_read: boolean;
  sent_push: boolean;
  sent_email: boolean;
  read_at?: Date;
  created_at: Date;
}

// ─── API Helpers ──────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: string[];
}
