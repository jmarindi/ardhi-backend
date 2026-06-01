import { db } from '../config/database';
import { redis } from '../config/redis';
import {
  hashPassword,
  comparePassword,
  generateTokenPair,
  generateSecureToken,
  hashToken,
  refreshTokenHash,
  verifyRefreshToken,
} from '../utils/auth';
import { AuthResponse, UserRole, SubscriptionTier } from '../models/types';
import dayjs from 'dayjs';
import logger from '../config/logger';

// ─── Registration ─────────────────────────────────────────────────────────────

export interface RegisterBuyerInput {
  email: string;
  phone: string;
  password: string;
}

export interface RegisterIndividualSellerInput extends RegisterBuyerInput {
  full_name: string;
  date_of_birth: string;
  national_id: string;
  current_location: string;
  permanent_address: string;
}

export interface RegisterCompanySellerInput extends RegisterBuyerInput {
  company_name: string;
  telephone: string;
  official_address: string;
  official_email: string;
  contact_person: string;
  company_size: string;
  registration_number: string;
  official_website?: string;
  tiktok_url?: string;
  twitter_url?: string;
  instagram_url?: string;
  facebook_url?: string;
  whatsapp_number?: string;
  about?: string;
}

export const registerBuyer = async (input: RegisterBuyerInput): Promise<AuthResponse> => {
  const existing = await db.query(
    'SELECT id FROM users WHERE email=$1 OR phone=$2',
    [input.email, input.phone]
  );
  if (existing.rows.length > 0)
    throw new Error('Email or phone already registered');

  const password_hash = await hashPassword(input.password);

  const { rows } = await db.query(
    `INSERT INTO users (email, phone, password_hash, role, subscription_tier)
     VALUES ($1, $2, $3, 'buyer', 'free')
     RETURNING *`,
    [input.email, input.phone, password_hash]
  );

  const user = rows[0];
  // Create free subscription record
  await db.query(
    `INSERT INTO subscriptions (user_id, tier) VALUES ($1, 'free')`,
    [user.id]
  );

  const tokens = generateTokenPair(user.id, user.role, user.subscription_tier);
  await saveRefreshToken(user.id, tokens.refreshToken);

  const { password_hash: _, ...safeUser } = user;
  return { user: safeUser, profile: null, tokens };
};

export const registerIndividualSeller = async (
  input: RegisterIndividualSellerInput
): Promise<AuthResponse> => {
  const existing = await db.query(
    'SELECT id FROM users WHERE email=$1 OR phone=$2',
    [input.email, input.phone]
  );
  if (existing.rows.length > 0)
    throw new Error('Email or phone already registered');

  const idCheck = await db.query(
    'SELECT id FROM individual_profiles WHERE national_id=$1',
    [input.national_id]
  );
  if (idCheck.rows.length > 0)
    throw new Error('National ID already registered');

  const password_hash = await hashPassword(input.password);

  return db.transaction(async (client) => {
    const userRes = await client.query(
      `INSERT INTO users (email, phone, password_hash, role, subscription_tier)
       VALUES ($1,$2,$3,'seller_individual','free') RETURNING *`,
      [input.email, input.phone, password_hash]
    );
    const user = userRes.rows[0];

    const profileRes = await client.query(
      `INSERT INTO individual_profiles
         (user_id, full_name, date_of_birth, national_id, current_location, permanent_address)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [user.id, input.full_name, input.date_of_birth, input.national_id,
       input.current_location, input.permanent_address]
    );

    await client.query(
      `INSERT INTO subscriptions (user_id, tier) VALUES ($1,'free')`,
      [user.id]
    );

    const tokens = generateTokenPair(user.id, user.role, user.subscription_tier);
    await saveRefreshToken(user.id, tokens.refreshToken);

    const { password_hash: _, ...safeUser } = user;
    return { user: safeUser, profile: profileRes.rows[0], tokens };
  });
};

export const registerCompanySeller = async (
  input: RegisterCompanySellerInput
): Promise<AuthResponse> => {
  const existing = await db.query(
    'SELECT id FROM users WHERE email=$1 OR phone=$2',
    [input.email, input.phone]
  );
  if (existing.rows.length > 0)
    throw new Error('Email or phone already registered');

  const regCheck = await db.query(
    'SELECT id FROM company_profiles WHERE registration_number=$1',
    [input.registration_number]
  );
  if (regCheck.rows.length > 0)
    throw new Error('Company registration number already used');

  const password_hash = await hashPassword(input.password);

  return db.transaction(async (client) => {
    const userRes = await client.query(
      `INSERT INTO users (email, phone, password_hash, role, subscription_tier)
       VALUES ($1,$2,$3,'seller_company','free') RETURNING *`,
      [input.email, input.phone, password_hash]
    );
    const user = userRes.rows[0];

    const profileRes = await client.query(
      `INSERT INTO company_profiles
         (user_id, company_name, telephone, official_address, official_email,
          contact_person, company_size, registration_number,
          official_website, tiktok_url, twitter_url, instagram_url,
          facebook_url, whatsapp_number, about)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [
        user.id, input.company_name, input.telephone, input.official_address,
        input.official_email, input.contact_person, input.company_size,
        input.registration_number, input.official_website || null,
        input.tiktok_url || null, input.twitter_url || null,
        input.instagram_url || null, input.facebook_url || null,
        input.whatsapp_number || null, input.about || null,
      ]
    );

    await client.query(
      `INSERT INTO subscriptions (user_id, tier) VALUES ($1,'free')`,
      [user.id]
    );

    const tokens = generateTokenPair(user.id, user.role, user.subscription_tier);
    await saveRefreshToken(user.id, tokens.refreshToken);

    const { password_hash: _, ...safeUser } = user;
    return { user: safeUser, profile: profileRes.rows[0], tokens };
  });
};

// ─── Login ────────────────────────────────────────────────────────────────────

export const login = async (
  emailOrPhone: string,
  password: string,
  deviceInfo?: string,
  ipAddress?: string
): Promise<AuthResponse> => {
  const { rows } = await db.query(
    `SELECT u.*,
       ip.full_name  AS ip_name,
       cp.company_name,
       ap.full_name  AS admin_name
     FROM users u
     LEFT JOIN individual_profiles ip ON ip.user_id = u.id
     LEFT JOIN company_profiles   cp ON cp.user_id = u.id
     LEFT JOIN admin_profiles      ap ON ap.user_id = u.id
     WHERE u.email=$1 OR u.phone=$1`,
    [emailOrPhone]
  );

  if (!rows[0]) throw new Error('Invalid credentials');

  const user = rows[0];
  if (!user.is_active) throw new Error('Account suspended');

  const ok = await comparePassword(password, user.password_hash);
  if (!ok) throw new Error('Invalid credentials');

  // Update last login
  await db.query('UPDATE users SET last_login_at=NOW() WHERE id=$1', [user.id]);

  const tokens = generateTokenPair(user.id, user.role, user.subscription_tier);
  await saveRefreshToken(user.id, tokens.refreshToken, deviceInfo, ipAddress);

  const { password_hash: _, ip_name, company_name, admin_name, ...safeUser } = user;

  // Build profile object (slim)
  let profile = null;
  if (user.role === 'seller_individual') {
    const p = await db.query('SELECT * FROM individual_profiles WHERE user_id=$1', [user.id]);
    profile = p.rows[0] || null;
  } else if (user.role === 'seller_company') {
    const p = await db.query('SELECT * FROM company_profiles WHERE user_id=$1', [user.id]);
    profile = p.rows[0] || null;
  } else if (user.role === 'admin') {
    const p = await db.query('SELECT * FROM admin_profiles WHERE user_id=$1', [user.id]);
    profile = p.rows[0] || null;
  }

  return { user: safeUser, profile, tokens };
};

// ─── Refresh tokens ───────────────────────────────────────────────────────────

export const refreshTokens = async (rawToken: string): Promise<{ accessToken: string; refreshToken: string }> => {
  const payload = verifyRefreshToken(rawToken);
  const tokenHash = refreshTokenHash(rawToken);

  const { rows } = await db.query(
    `SELECT * FROM refresh_tokens
     WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );

  if (!rows[0]) throw new Error('Invalid or expired refresh token');

  // Rotate: revoke old, issue new
  await db.query(
    'UPDATE refresh_tokens SET revoked_at=NOW() WHERE id=$1',
    [rows[0].id]
  );

  const userRes = await db.query(
    'SELECT role, subscription_tier FROM users WHERE id=$1 AND is_active=true',
    [payload.sub]
  );
  if (!userRes.rows[0]) throw new Error('User not found');

  const newTokens = generateTokenPair(
    payload.sub,
    userRes.rows[0].role,
    userRes.rows[0].subscription_tier
  );
  await saveRefreshToken(payload.sub, newTokens.refreshToken);

  return newTokens;
};

export const logout = async (rawToken: string): Promise<void> => {
  const tokenHash = refreshTokenHash(rawToken);
  await db.query(
    'UPDATE refresh_tokens SET revoked_at=NOW() WHERE token_hash=$1',
    [tokenHash]
  );
};

// ─── Password reset ───────────────────────────────────────────────────────────

export const requestPasswordReset = async (email: string): Promise<string> => {
  const { rows } = await db.query('SELECT id FROM users WHERE email=$1', [email]);
  if (!rows[0]) return 'ok'; // don't reveal existence

  const token = generateSecureToken();
  const tokenHash = hashToken(token);
  const expires = dayjs().add(1, 'hour').toDate();

  await db.query(
    'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2,$3)',
    [rows[0].id, tokenHash, expires]
  );

  return token; // caller sends via email
};

export const resetPassword = async (
  token: string,
  newPassword: string
): Promise<void> => {
  const tokenHash = hashToken(token);
  const { rows } = await db.query(
    `SELECT * FROM password_resets
     WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );
  if (!rows[0]) throw new Error('Invalid or expired reset token');

  const password_hash = await hashPassword(newPassword);

  await db.transaction(async (client) => {
    await client.query('UPDATE users SET password_hash=$1 WHERE id=$2', [
      password_hash, rows[0].user_id,
    ]);
    await client.query(
      'UPDATE password_resets SET used_at=NOW() WHERE id=$1',
      [rows[0].id]
    );
    // Revoke all refresh tokens for security
    await client.query(
      'UPDATE refresh_tokens SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL',
      [rows[0].user_id]
    );
  });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const saveRefreshToken = async (
  userId: string,
  rawToken: string,
  deviceInfo?: string,
  ipAddress?: string
) => {
  const tokenHash = refreshTokenHash(rawToken);
  const expires = dayjs().add(30, 'day').toDate();
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, device_info, ip_address, expires_at)
     VALUES ($1,$2,$3,$4::inet,$5)`,
    [userId, tokenHash, deviceInfo || null, ipAddress || null, expires]
  );
};
