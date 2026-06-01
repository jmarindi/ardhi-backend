import { db } from '../config/database';
import { uploadPhoto } from './storage.service';
import logger from '../config/logger';

// ─── Profile ──────────────────────────────────────────────────────────────────

export const getMyProfile = async (userId: string) => {
  const userRes = await db.query(
    `SELECT id,email,phone,role,subscription_tier,subscription_expires_at,
            is_active,is_verified,email_verified_at,last_login_at,created_at
     FROM users WHERE id=$1`,
    [userId]
  );
  const user = userRes.rows[0];
  if (!user) return null;

  let profile = null;
  if (user.role === 'seller_individual') {
    const p = await db.query('SELECT * FROM individual_profiles WHERE user_id=$1', [userId]);
    profile = p.rows[0];
  } else if (user.role === 'seller_company') {
    const p = await db.query('SELECT * FROM company_profiles WHERE user_id=$1', [userId]);
    profile = p.rows[0];
  } else if (user.role === 'admin') {
    const p = await db.query('SELECT * FROM admin_profiles WHERE user_id=$1', [userId]);
    profile = p.rows[0];
  }

  const subRes = await db.query('SELECT * FROM subscriptions WHERE user_id=$1', [userId]);

  return { user, profile, subscription: subRes.rows[0] || null };
};

export const updateIndividualProfile = async (
  userId: string,
  updates: {
    full_name?: string;
    current_location?: string;
    permanent_address?: string;
    phone?: string;
  }
) => {
  const sets: string[] = [];
  const vals: unknown[] = [];
  let pi = 1;

  if (updates.full_name)         { sets.push(`full_name=$${pi++}`);         vals.push(updates.full_name); }
  if (updates.current_location)  { sets.push(`current_location=$${pi++}`);  vals.push(updates.current_location); }
  if (updates.permanent_address) { sets.push(`permanent_address=$${pi++}`); vals.push(updates.permanent_address); }

  if (sets.length > 0) {
    vals.push(userId);
    await db.query(
      `UPDATE individual_profiles SET ${sets.join(',')} WHERE user_id=$${pi}`,
      vals
    );
  }

  if (updates.phone) {
    await db.query('UPDATE users SET phone=$1 WHERE id=$2', [updates.phone, userId]);
  }
};

export const uploadPassportPhoto = async (
  userId: string,
  file: Express.Multer.File
): Promise<string> => {
  const result = await uploadPhoto(file.buffer, file.originalname, `profiles/${userId}`);
  await db.query(
    'UPDATE individual_profiles SET passport_photo_url=$1 WHERE user_id=$2',
    [result.url, userId]
  );
  return result.url;
};

export const uploadCompanyLogo = async (
  userId: string,
  file: Express.Multer.File
): Promise<string> => {
  const result = await uploadPhoto(file.buffer, file.originalname, `logos/${userId}`);
  await db.query(
    'UPDATE company_profiles SET logo_url=$1 WHERE user_id=$2',
    [result.url, userId]
  );
  return result.url;
};

export const updateCompanyProfile = async (
  userId: string,
  updates: Record<string, string>
) => {
  const allowed = [
    'company_name','telephone','official_address','official_email',
    'official_website','tiktok_url','twitter_url','instagram_url',
    'facebook_url','whatsapp_number','contact_person','about',
  ];
  const sets: string[] = [];
  const vals: unknown[] = [];
  let pi = 1;

  for (const key of allowed) {
    if (updates[key] !== undefined) {
      sets.push(`${key}=$${pi++}`);
      vals.push(updates[key]);
    }
  }

  if (sets.length === 0) return;
  vals.push(userId);
  await db.query(
    `UPDATE company_profiles SET ${sets.join(',')} WHERE user_id=$${pi}`,
    vals
  );
};

// ─── Notifications ────────────────────────────────────────────────────────────

export const getNotifications = async (userId: string, page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  const { rows } = await db.query(
    `SELECT * FROM notifications WHERE user_id=$1
     ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  const count = await db.query(
    'SELECT COUNT(*) FROM notifications WHERE user_id=$1 AND is_read=false',
    [userId]
  );
  return { notifications: rows, unread_count: parseInt(count.rows[0].count) };
};

export const markNotificationsRead = async (userId: string, ids?: string[]) => {
  if (ids?.length) {
    await db.query(
      `UPDATE notifications SET is_read=true, read_at=NOW()
       WHERE user_id=$1 AND id = ANY($2::uuid[])`,
      [userId, ids]
    );
  } else {
    await db.query(
      `UPDATE notifications SET is_read=true, read_at=NOW() WHERE user_id=$1`,
      [userId]
    );
  }
};

export const updateFcmToken = async (userId: string, token: string) => {
  await db.query('UPDATE users SET fcm_token=$1 WHERE id=$2', [token, userId]);
};

// ─── Admin: user management ───────────────────────────────────────────────────

export const adminListUsers = async (
  page = 1,
  limit = 50,
  role?: string,
  tier?: string,
  search?: string
) => {
  const conditions: string[] = [];
  const params: unknown[] = [];
  let pi = 1;

  if (role)   { conditions.push(`u.role=$${pi++}`);              params.push(role); }
  if (tier)   { conditions.push(`u.subscription_tier=$${pi++}`); params.push(tier); }
  if (search) {
    conditions.push(`(u.email ILIKE $${pi} OR u.phone ILIKE $${pi})`);
    params.push(`%${search}%`); pi++;
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countRes = await db.query(`SELECT COUNT(*) FROM users u ${where}`, params);
  const total = parseInt(countRes.rows[0].count);

  const { rows } = await db.query(
    `SELECT u.id,u.email,u.phone,u.role,u.subscription_tier,
            u.is_active,u.is_verified,u.last_login_at,u.created_at,
            ip.full_name, cp.company_name
     FROM users u
     LEFT JOIN individual_profiles ip ON ip.user_id=u.id
     LEFT JOIN company_profiles    cp ON cp.user_id=u.id
     ${where}
     ORDER BY u.created_at DESC
     LIMIT $${pi++} OFFSET $${pi++}`,
    [...params, limit, offset]
  );

  return { users: rows, total, page, limit };
};

export const adminSuspendUser = async (
  adminId: string,
  userId: string,
  reason: string
) => {
  await db.query('UPDATE users SET is_active=false WHERE id=$1', [userId]);
  await db.query(
    `INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, after_data)
     VALUES ($1,'suspend_user','user',$2,$3)`,
    [adminId, userId, JSON.stringify({ reason })]
  );
};

export const adminActivateUser = async (adminId: string, userId: string) => {
  await db.query('UPDATE users SET is_active=true WHERE id=$1', [userId]);
  await db.query(
    `INSERT INTO admin_audit_log (admin_id, action, target_type, target_id)
     VALUES ($1,'activate_user','user',$2)`,
    [adminId, userId]
  );
};

export const adminSuspendListing = async (
  adminId: string,
  listingId: string,
  reason: string
) => {
  await db.query(
    `UPDATE listings SET status='suspended' WHERE id=$1`,
    [listingId]
  );
  await db.query(
    `INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, after_data)
     VALUES ($1,'suspend_listing','listing',$2,$3)`,
    [adminId, listingId, JSON.stringify({ reason })]
  );
};

export const adminGetStats = async () => {
  const { rows } = await db.query('SELECT * FROM v_admin_stats');
  const recentListings = await db.query(
    `SELECT l.id, l.county, l.price_ksh, l.status, l.created_at,
            COALESCE(ip.full_name, cp.company_name) AS seller_name
     FROM listings l
     JOIN users u ON u.id=l.seller_id
     LEFT JOIN individual_profiles ip ON ip.user_id=u.id
     LEFT JOIN company_profiles    cp ON cp.user_id=u.id
     ORDER BY l.created_at DESC LIMIT 10`
  );
  const recentPayments = await db.query(
    `SELECT p.id, p.amount_ksh, p.provider, p.status, p.created_at,
            u.email
     FROM payments p JOIN users u ON u.id=p.user_id
     ORDER BY p.created_at DESC LIMIT 10`
  );

  return {
    stats: rows[0],
    recent_listings: recentListings.rows,
    recent_payments: recentPayments.rows,
  };
};

export const adminGetAuditLog = async (page = 1, limit = 50) => {
  const offset = (page - 1) * limit;
  const { rows } = await db.query(
    `SELECT al.*, u.email AS admin_email
     FROM admin_audit_log al
     JOIN users u ON u.id=al.admin_id
     ORDER BY al.created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  const count = await db.query('SELECT COUNT(*) FROM admin_audit_log');
  return { logs: rows, total: parseInt(count.rows[0].count) };
};
