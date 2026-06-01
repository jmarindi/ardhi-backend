import { db } from '../config/database';
import { pointsToWKT, validateKenyaPolygon } from '../utils/geo';
import {
  CreateListingInput,
  ListingFilters,
  GeoPoint,
} from '../models/types';
import { uploadPhoto, uploadVideo } from './storage.service';
import dayjs from 'dayjs';
import logger from '../config/logger';

const FREE_TTL_HOURS = Number(process.env.FREE_LISTING_TTL_HOURS) || 48;

// ─── Create ───────────────────────────────────────────────────────────────────

export const createListing = async (
  sellerId: string,
  input: CreateListingInput,
  isPremiumListing: boolean
): Promise<string> => {
  // Validate polygon
  if (!input.boundary || input.boundary.length < 3)
    throw new Error('Boundary must have at least 3 GPS points');

  if (!validateKenyaPolygon(input.boundary))
    throw new Error('All coordinates must be within Kenya');

  const wkt = pointsToWKT(input.boundary as GeoPoint[]);
  const now = dayjs();
  const expiresAt = now.add(FREE_TTL_HOURS, 'hour').toDate();

  const { rows } = await db.query(
    `INSERT INTO listings (
       seller_id, status, is_premium_listing,
       live_at, expires_at,
       ownership_type, owner_name, owner_phone,
       boundary,
       county, sub_county, ward, nearest_town, land_registry,
       dist_tarmac_km, dist_town_km, dist_hospital_km,
       dist_public_school_km, dist_private_school_km,
       price_ksh, payment_plan, installment_details,
       has_electricity, has_water, extra_details
     ) VALUES (
       $1,'live',$2,
       NOW(),$3,
       $4,$5,$6,
       ST_GeomFromText($7,4326),
       $8,$9,$10,$11,$12,
       $13,$14,$15,$16,$17,
       $18,$19,$20,
       $21,$22,$23
     ) RETURNING id`,
    [
      sellerId, isPremiumListing,
      expiresAt,
      input.ownership_type, input.owner_name || null, input.owner_phone || null,
      wkt,
      input.county || null, input.sub_county || null,
      input.ward || null, input.nearest_town || null, input.land_registry,
      input.dist_tarmac_km || null, input.dist_town_km || null,
      input.dist_hospital_km || null, input.dist_public_school_km || null,
      input.dist_private_school_km || null,
      input.price_ksh, input.payment_plan, input.installment_details || null,
      input.has_electricity, input.has_water, input.extra_details || null,
    ]
  );

  return rows[0].id;
};

// ─── Media upload ─────────────────────────────────────────────────────────────

export const attachMedia = async (
  listingId: string,
  photos: Express.Multer.File[],
  video?: Express.Multer.File
): Promise<void> => {
  const folder = `listings/${listingId}`;

  // Upload photos (max 20)
  const photoUploads = photos.slice(0, 20).map((file, i) =>
    uploadPhoto(file.buffer, file.originalname, folder).then((result) =>
      db.query(
        `INSERT INTO listing_media (listing_id, media_type, url, thumbnail_url, file_size_mb, sort_order)
         VALUES ($1,'photo',$2,$3,$4,$5)`,
        [listingId, result.url, result.thumbnail_url, result.file_size_mb, i]
      )
    )
  );

  await Promise.all(photoUploads);

  // Upload video if provided
  if (video) {
    const sizeMb = video.buffer.length / (1024 * 1024);
    if (sizeMb > 10) throw new Error('Video must be under 10 MB');

    const result = await uploadVideo(video.buffer, video.originalname, folder);
    await db.query(
      `INSERT INTO listing_media (listing_id, media_type, url, file_size_mb)
       VALUES ($1,'video',$2,$3)`,
      [listingId, result.url, result.file_size_mb]
    );
  }
};

// ─── Read (public / free tier) ────────────────────────────────────────────────

export const getListingsForFree = async (
  filters: ListingFilters
): Promise<{ rows: unknown[]; total: number }> => {
  const page = filters.page || 1;
  const limit = Math.min(filters.limit || 20, 50);
  const offset = (page - 1) * limit;

  const conditions: string[] = ["l.status = 'live'"];
  const params: unknown[] = [];
  let pi = 1;

  if (filters.county) {
    conditions.push(`l.county ILIKE $${pi++}`);
    params.push(`%${filters.county}%`);
  }
  if (filters.min_price !== undefined) {
    conditions.push(`l.price_ksh >= $${pi++}`);
    params.push(filters.min_price);
  }
  if (filters.max_price !== undefined) {
    conditions.push(`l.price_ksh <= $${pi++}`);
    params.push(filters.max_price);
  }
  if (filters.min_area_acres !== undefined) {
    conditions.push(`l.area_acres >= $${pi++}`);
    params.push(filters.min_area_acres);
  }
  if (filters.max_area_acres !== undefined) {
    conditions.push(`l.area_acres <= $${pi++}`);
    params.push(filters.max_area_acres);
  }
  if (filters.land_registry) {
    conditions.push(`l.land_registry = $${pi++}`);
    params.push(filters.land_registry);
  }
  if (filters.date_from) {
    conditions.push(`l.created_at >= $${pi++}`);
    params.push(filters.date_from);
  }
  if (filters.date_to) {
    conditions.push(`l.created_at <= $${pi++}`);
    params.push(filters.date_to);
  }

  const where = conditions.join(' AND ');
  const orderMap: Record<string, string> = {
    price_asc: 'l.price_ksh ASC',
    price_desc: 'l.price_ksh DESC',
    newest: 'l.created_at DESC',
    oldest: 'l.created_at ASC',
    area_asc: 'l.area_acres ASC',
    area_desc: 'l.area_acres DESC',
  };
  const order = orderMap[filters.sort || 'newest'];

  const countRes = await db.query(
    `SELECT COUNT(*) FROM listings l WHERE ${where}`,
    params
  );
  const total = parseInt(countRes.rows[0].count);

  // Free tier: return only 50% of listings (deterministic using listing id hash)
  const dataRes = await db.query(
    `SELECT
       l.id, l.status, l.county, l.sub_county, l.ward, l.nearest_town,
       l.land_registry, l.area_sqm, l.area_acres, l.area_hectares,
       l.price_ksh, l.payment_plan, l.has_electricity, l.has_water,
       l.dist_tarmac_km, l.dist_town_km,
       l.view_count, l.live_at, l.expires_at, l.created_at,
       ST_AsGeoJSON(l.centroid)::jsonb AS centroid_geojson,
       COALESCE(AVG(r.stars),0)::NUMERIC(3,1) AS avg_rating,
       COUNT(DISTINCT r.id) AS rating_count,
       (SELECT ARRAY_AGG(url ORDER BY sort_order) FROM (
          SELECT url, sort_order FROM listing_media
          WHERE listing_id=l.id AND media_type='photo'
          ORDER BY sort_order LIMIT 3
        ) m) AS photos
     FROM listings l
     LEFT JOIN listing_ratings r ON r.listing_id = l.id
     WHERE ${where}
     GROUP BY l.id
     ORDER BY ${order}
     LIMIT $${pi++} OFFSET $${pi++}`,
    [...params, limit * 2, offset] // fetch 2x then slice half
  );

  // Return random 50% of result set (deterministic by listing id)
  const half = Math.ceil(dataRes.rows.length / 2);
  const halfRows = dataRes.rows.filter((_, i) => i % 2 === 0).slice(0, half);

  return { rows: halfRows, total: Math.ceil(total / 2) };
};

// ─── Read (premium tier) ──────────────────────────────────────────────────────

export const getListingsForPremium = async (
  filters: ListingFilters
): Promise<{ rows: unknown[]; total: number }> => {
  const page = filters.page || 1;
  const limit = Math.min(filters.limit || 20, 50);
  const offset = (page - 1) * limit;

  const conditions: string[] = ["l.status = 'live'"];
  const params: unknown[] = [];
  let pi = 1;

  if (filters.county) { conditions.push(`l.county ILIKE $${pi++}`); params.push(`%${filters.county}%`); }
  if (filters.min_price !== undefined) { conditions.push(`l.price_ksh >= $${pi++}`); params.push(filters.min_price); }
  if (filters.max_price !== undefined) { conditions.push(`l.price_ksh <= $${pi++}`); params.push(filters.max_price); }
  if (filters.min_area_acres !== undefined) { conditions.push(`l.area_acres >= $${pi++}`); params.push(filters.min_area_acres); }
  if (filters.max_area_acres !== undefined) { conditions.push(`l.area_acres <= $${pi++}`); params.push(filters.max_area_acres); }
  if (filters.payment_plan) { conditions.push(`l.payment_plan = $${pi++}`); params.push(filters.payment_plan); }
  if (filters.has_electricity !== undefined) { conditions.push(`l.has_electricity = $${pi++}`); params.push(filters.has_electricity); }
  if (filters.has_water !== undefined) { conditions.push(`l.has_water = $${pi++}`); params.push(filters.has_water); }
  if (filters.land_registry) { conditions.push(`l.land_registry = $${pi++}`); params.push(filters.land_registry); }
  if (filters.date_from) { conditions.push(`l.created_at >= $${pi++}`); params.push(filters.date_from); }
  if (filters.date_to) { conditions.push(`l.created_at <= $${pi++}`); params.push(filters.date_to); }
  if (filters.min_interest !== undefined) { conditions.push(`l.interest_count >= $${pi++}`); params.push(filters.min_interest); }

  const where = conditions.join(' AND ');
  const orderMap: Record<string, string> = {
    price_asc: 'l.price_ksh ASC',
    price_desc: 'l.price_ksh DESC',
    newest: 'l.created_at DESC',
    oldest: 'l.created_at ASC',
    area_asc: 'l.area_acres ASC',
    area_desc: 'l.area_acres DESC',
    most_interest: 'l.interest_count DESC',
  };
  const order = orderMap[filters.sort || 'newest'];

  const countRes = await db.query(
    `SELECT COUNT(*) FROM listings l WHERE ${where}`, params
  );
  const total = parseInt(countRes.rows[0].count);

  const dataRes = await db.query(
    `SELECT
       l.*,
       ST_AsGeoJSON(l.boundary)::jsonb  AS boundary_geojson,
       ST_AsGeoJSON(l.centroid)::jsonb  AS centroid_geojson,
       COALESCE(AVG(r.stars),0)::NUMERIC(3,1) AS avg_rating,
       COUNT(DISTINCT r.id) AS rating_count,
       (SELECT ARRAY_AGG(url ORDER BY sort_order) FROM listing_media
        WHERE listing_id=l.id AND media_type='photo') AS photos,
       (SELECT url FROM listing_media WHERE listing_id=l.id AND media_type='video' LIMIT 1) AS video_url
     FROM listings l
     LEFT JOIN listing_ratings r ON r.listing_id=l.id
     WHERE ${where}
     GROUP BY l.id
     ORDER BY ${order}
     LIMIT $${pi++} OFFSET $${pi++}`,
    [...params, limit, offset]
  );

  return { rows: dataRes.rows, total };
};

// ─── Single listing ───────────────────────────────────────────────────────────

export const getListingById = async (
  id: string,
  isPremium: boolean,
  viewerUserId?: string
): Promise<unknown> => {
  // Increment view count
  await db.query('UPDATE listings SET view_count = view_count + 1 WHERE id=$1', [id]);

  if (isPremium) {
    const { rows } = await db.query(
      `SELECT l.*,
         ST_AsGeoJSON(l.boundary)::jsonb AS boundary_geojson,
         ST_AsGeoJSON(l.centroid)::jsonb AS centroid_geojson,
         COALESCE(AVG(r.stars),0)::NUMERIC(3,1) AS avg_rating,
         COUNT(DISTINCT r.id) AS rating_count,
         (SELECT ARRAY_AGG(url ORDER BY sort_order) FROM listing_media
          WHERE listing_id=l.id AND media_type='photo') AS photos,
         (SELECT url FROM listing_media WHERE listing_id=l.id AND media_type='video' LIMIT 1) AS video_url,
         ${viewerUserId ? `EXISTS(SELECT 1 FROM listing_interests WHERE listing_id=l.id AND user_id='${viewerUserId}')` : 'false'} AS user_has_interest,
         ${viewerUserId ? `(SELECT stars FROM listing_ratings WHERE listing_id=l.id AND user_id='${viewerUserId}')` : 'NULL'} AS user_rating
       FROM listings l
       LEFT JOIN listing_ratings r ON r.listing_id=l.id
       WHERE l.id=$1
       GROUP BY l.id`,
      [id]
    );
    return rows[0] || null;
  }

  const { rows } = await db.query(
    `SELECT
       l.id, l.status, l.county, l.sub_county, l.ward, l.nearest_town,
       l.land_registry, l.area_sqm, l.area_acres, l.area_hectares,
       l.price_ksh, l.payment_plan, l.has_electricity, l.has_water,
       l.ownership_type, l.dist_tarmac_km, l.dist_town_km, l.dist_hospital_km,
       l.view_count, l.live_at, l.expires_at, l.created_at,
       ST_AsGeoJSON(l.centroid)::jsonb AS centroid_geojson,
       COALESCE(AVG(r.stars),0)::NUMERIC(3,1) AS avg_rating,
       COUNT(DISTINCT r.id) AS rating_count,
       (SELECT ARRAY_AGG(url ORDER BY sort_order) FROM (
          SELECT url, sort_order FROM listing_media
          WHERE listing_id=l.id AND media_type='photo'
          ORDER BY sort_order LIMIT 3
        ) m) AS photos
     FROM listings l
     LEFT JOIN listing_ratings r ON r.listing_id=l.id
     WHERE l.id=$1 AND l.status='live'
     GROUP BY l.id`,
    [id]
  );
  return rows[0] || null;
};

// ─── Seller's own listings ────────────────────────────────────────────────────

export const getMyListings = async (sellerId: string): Promise<unknown[]> => {
  const { rows } = await db.query(
    `SELECT l.*,
       ST_AsGeoJSON(l.boundary)::jsonb AS boundary_geojson,
       ST_AsGeoJSON(l.centroid)::jsonb AS centroid_geojson,
       COALESCE(AVG(r.stars),0)::NUMERIC(3,1) AS avg_rating,
       COUNT(DISTINCT r.id) AS rating_count,
       (SELECT ARRAY_AGG(url ORDER BY sort_order) FROM listing_media
        WHERE listing_id=l.id AND media_type='photo') AS photos,
       (SELECT url FROM listing_media WHERE listing_id=l.id AND media_type='video' LIMIT 1) AS video_url
     FROM listings l
     LEFT JOIN listing_ratings r ON r.listing_id=l.id
     WHERE l.seller_id=$1
     GROUP BY l.id
     ORDER BY l.created_at DESC`,
    [sellerId]
  );
  return rows;
};

// ─── Update ───────────────────────────────────────────────────────────────────

export const updateListing = async (
  id: string,
  sellerId: string,
  updates: Partial<CreateListingInput>
): Promise<void> => {
  const listing = await db.query(
    `SELECT id, seller_id, status FROM listings WHERE id=$1`, [id]
  );
  if (!listing.rows[0]) throw new Error('Listing not found');
  if (listing.rows[0].seller_id !== sellerId) throw new Error('Not your listing');
  if (listing.rows[0].status === 'sold') throw new Error('Cannot edit a sold listing');

  const sets: string[] = [];
  const vals: unknown[] = [];
  let pi = 1;

  const allowed = [
    'ownership_type','owner_name','owner_phone','county','sub_county','ward',
    'nearest_town','land_registry','dist_tarmac_km','dist_town_km',
    'dist_hospital_km','dist_public_school_km','dist_private_school_km',
    'price_ksh','payment_plan','installment_details','has_electricity',
    'has_water','extra_details',
  ];

  for (const key of allowed) {
    if (updates[key as keyof CreateListingInput] !== undefined) {
      sets.push(`${key}=$${pi++}`);
      vals.push(updates[key as keyof CreateListingInput]);
    }
  }

  if (updates.boundary) {
    const wkt = pointsToWKT(updates.boundary as GeoPoint[]);
    sets.push(`boundary=ST_GeomFromText($${pi++},4326)`);
    vals.push(wkt);
  }

  if (sets.length === 0) return;
  vals.push(id);
  await db.query(`UPDATE listings SET ${sets.join(',')} WHERE id=$${pi}`, vals);
};

// ─── Mark as sold ─────────────────────────────────────────────────────────────

export const markAsSold = async (id: string, sellerId: string): Promise<void> => {
  await db.query(
    `UPDATE listings SET status='sold', sold_at=NOW()
     WHERE id=$1 AND seller_id=$2`,
    [id, sellerId]
  );
};

// ─── Reactivate (after payment) ───────────────────────────────────────────────

export const reactivateListing = async (id: string): Promise<void> => {
  const expiresAt = dayjs().add(FREE_TTL_HOURS, 'hour').toDate();
  await db.query(
    `UPDATE listings SET status='live', live_at=NOW(), expires_at=$1
     WHERE id=$2`,
    [expiresAt, id]
  );
};

// ─── Interest & ratings ───────────────────────────────────────────────────────

export const toggleInterest = async (
  listingId: string,
  userId: string
): Promise<{ interested: boolean }> => {
  const existing = await db.query(
    'SELECT id FROM listing_interests WHERE listing_id=$1 AND user_id=$2',
    [listingId, userId]
  );

  if (existing.rows[0]) {
    await db.query(
      'DELETE FROM listing_interests WHERE listing_id=$1 AND user_id=$2',
      [listingId, userId]
    );
    return { interested: false };
  }

  await db.query(
    'INSERT INTO listing_interests (listing_id, user_id) VALUES ($1,$2)',
    [listingId, userId]
  );
  return { interested: true };
};

export const rateListing = async (
  listingId: string,
  userId: string,
  stars: number
): Promise<void> => {
  await db.query(
    `INSERT INTO listing_ratings (listing_id, user_id, stars)
     VALUES ($1,$2,$3)
     ON CONFLICT (listing_id, user_id)
     DO UPDATE SET stars=$3, updated_at=NOW()`,
    [listingId, userId, stars]
  );
};

// ─── Cron: expire listings ────────────────────────────────────────────────────

export const expireStaleListings = async (): Promise<number> => {
  const { rows } = await db.query(
    `UPDATE listings
     SET status='expired'
     WHERE status='live'
       AND is_premium_listing=false
       AND expires_at < NOW()
     RETURNING id, seller_id`,
  );

  logger.info(`Expired ${rows.length} listings`);
  return rows.length;
};
