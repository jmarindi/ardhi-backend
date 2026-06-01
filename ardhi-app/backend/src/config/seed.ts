import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { v4 as uuid } from 'uuid';

dotenv.config();

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'ardhi_db',
  user:     process.env.DB_USER     || 'ardhi_user',
  password: process.env.DB_PASSWORD || '',
});

const seed = async () => {
  const client = await pool.connect();
  console.log('🌱 Seeding database…\n');

  try {
    await client.query('BEGIN');

    const adminPass    = await bcrypt.hash('Admin@1234', 12);
    const sellerPass   = await bcrypt.hash('Seller@1234', 12);
    const buyerPass    = await bcrypt.hash('Buyer@1234', 12);
    const companyPass  = await bcrypt.hash('Company@1234', 12);
    const premiumPass  = await bcrypt.hash('Premium@1234', 12);

    // ── Admin ────────────────────────────────────────────────────────────────
    const adminId = uuid();
    await client.query(
      `INSERT INTO users (id,email,phone,password_hash,role,subscription_tier,is_active,is_verified)
       VALUES ($1,'admin@ardhi.co.ke','+254700000001',$2,'admin','premium',true,true)
       ON CONFLICT (email) DO NOTHING`,
      [adminId, adminPass]
    );
    await client.query(
      `INSERT INTO admin_profiles (user_id,full_name,department,permissions)
       VALUES ($1,'Ardhi Admin','Platform Operations','["all"]'::jsonb)
       ON CONFLICT (user_id) DO NOTHING`,
      [adminId]
    );
    console.log('✅ Admin created  → admin@ardhi.co.ke / Admin@1234');

    // ── Individual seller ────────────────────────────────────────────────────
    const sellerId = uuid();
    await client.query(
      `INSERT INTO users (id,email,phone,password_hash,role,subscription_tier,is_active,is_verified)
       VALUES ($1,'seller@ardhi.co.ke','+254711000002',$2,'seller_individual','free',true,true)
       ON CONFLICT (email) DO NOTHING`,
      [sellerId, sellerPass]
    );
    await client.query(
      `INSERT INTO individual_profiles
         (user_id,full_name,date_of_birth,national_id,current_location,permanent_address)
       VALUES ($1,'James Kamau Njoroge','1985-03-15','12345678','Kajiado, Kenya','P.O Box 100, Kajiado')
       ON CONFLICT (user_id) DO NOTHING`,
      [sellerId]
    );
    await client.query(
      `INSERT INTO subscriptions (user_id,tier) VALUES ($1,'free') ON CONFLICT (user_id) DO NOTHING`,
      [sellerId]
    );
    console.log('✅ Individual seller → seller@ardhi.co.ke / Seller@1234');

    // ── Company seller ───────────────────────────────────────────────────────
    const companyId = uuid();
    await client.query(
      `INSERT INTO users (id,email,phone,password_hash,role,subscription_tier,is_active,is_verified)
       VALUES ($1,'info@kenyalandco.co.ke','+254722000003',$2,'seller_company','premium',true,true)
       ON CONFLICT (email) DO NOTHING`,
      [companyId, companyPass]
    );
    await client.query(
      `INSERT INTO company_profiles
         (user_id,company_name,telephone,official_address,official_email,
          contact_person,company_size,registration_number,about,is_verified)
       VALUES ($1,'Kenya Land Co. Ltd','+254722000003','Westlands Business Park, Nairobi',
               'info@kenyalandco.co.ke','Sarah Wanjiku','11-50','CPR/2019/12345',
               'Leading land brokerage firm operating across Kenya since 2005.',true)
       ON CONFLICT (user_id) DO NOTHING`,
      [companyId]
    );
    await client.query(
      `INSERT INTO subscriptions (user_id,tier,period,started_at,expires_at)
       VALUES ($1,'premium','yearly',NOW(),NOW()+INTERVAL '1 year')
       ON CONFLICT (user_id) DO NOTHING`,
      [companyId]
    );
    console.log('✅ Company seller  → info@kenyalandco.co.ke / Company@1234');

    // ── Free buyer ───────────────────────────────────────────────────────────
    const buyerId = uuid();
    await client.query(
      `INSERT INTO users (id,email,phone,password_hash,role,subscription_tier,is_active,is_verified)
       VALUES ($1,'buyer@ardhi.co.ke','+254733000004',$2,'buyer','free',true,true)
       ON CONFLICT (email) DO NOTHING`,
      [buyerId, buyerPass]
    );
    await client.query(
      `INSERT INTO subscriptions (user_id,tier) VALUES ($1,'free') ON CONFLICT (user_id) DO NOTHING`,
      [buyerId]
    );
    console.log('✅ Free buyer      → buyer@ardhi.co.ke / Buyer@1234');

    // ── Premium buyer ────────────────────────────────────────────────────────
    const premiumId = uuid();
    await client.query(
      `INSERT INTO users (id,email,phone,password_hash,role,subscription_tier,
                          subscription_expires_at,is_active,is_verified)
       VALUES ($1,'premium@ardhi.co.ke','+254744000005',$2,'buyer','premium',
               NOW()+INTERVAL '30 days',true,true)
       ON CONFLICT (email) DO NOTHING`,
      [premiumId, premiumPass]
    );
    await client.query(
      `INSERT INTO subscriptions (user_id,tier,period,started_at,expires_at)
       VALUES ($1,'premium','monthly',NOW(),NOW()+INTERVAL '30 days')
       ON CONFLICT (user_id) DO NOTHING`,
      [premiumId]
    );
    console.log('✅ Premium buyer   → premium@ardhi.co.ke / Premium@1234');

    // ── Sample listings ──────────────────────────────────────────────────────
    // Listing 1 — Kajiado (individual seller)
    const listing1Id = uuid();
    await client.query(
      `INSERT INTO listings
         (id,seller_id,status,is_premium_listing,live_at,expires_at,
          ownership_type,boundary,county,sub_county,nearest_town,land_registry,
          dist_tarmac_km,dist_town_km,dist_hospital_km,dist_public_school_km,
          price_ksh,payment_plan,has_electricity,has_water,extra_details)
       VALUES
         ($1,$2,'live',false,NOW(),NOW()+INTERVAL '2 days',
          'owner',
          ST_GeomFromText('POLYGON((36.7820 -1.7010,36.7850 -1.7010,36.7850 -1.7040,36.7820 -1.7040,36.7820 -1.7010))',4326),
          'Kajiado','Kajiado North','Kitengela','kajiado',
          0.3,2.1,3.5,1.0,
          2500000,'cash',true,false,
          'Prime plot on tarmac road. Title deed available. Ideal for residential development.')
       ON CONFLICT DO NOTHING`,
      [listing1Id, sellerId]
    );

    // Listing 2 — Nairobi (company seller, premium)
    const listing2Id = uuid();
    await client.query(
      `INSERT INTO listings
         (id,seller_id,status,is_premium_listing,live_at,expires_at,
          ownership_type,boundary,county,sub_county,nearest_town,land_registry,
          dist_tarmac_km,dist_town_km,dist_hospital_km,dist_public_school_km,
          dist_private_school_km,price_ksh,payment_plan,installment_details,
          has_electricity,has_water,extra_details)
       VALUES
         ($1,$2,'live',true,NOW(),NOW()+INTERVAL '365 days',
          'owner',
          ST_GeomFromText('POLYGON((36.8172 -1.2841,36.8202 -1.2841,36.8202 -1.2871,36.8172 -1.2871,36.8172 -1.2841))',4326),
          'Nairobi','Westlands','Westlands','nairobi',
          0.1,0.5,1.0,0.8,1.2,
          15000000,'installments','30% deposit, 12 monthly installments available',
          true,true,
          'Commercial plot in Westlands. All utilities connected. Ready to build.')
       ON CONFLICT DO NOTHING`,
      [listing2Id, companyId]
    );

    // Listing 3 — Nakuru (individual seller)
    const listing3Id = uuid();
    await client.query(
      `INSERT INTO listings
         (id,seller_id,status,is_premium_listing,live_at,expires_at,
          ownership_type,boundary,county,nearest_town,land_registry,
          dist_tarmac_km,dist_town_km,price_ksh,payment_plan,
          has_electricity,has_water,extra_details)
       VALUES
         ($1,$2,'live',false,NOW(),NOW()+INTERVAL '2 days',
          'agent',
          ST_GeomFromText('POLYGON((36.0667 -0.2833,36.0700 -0.2833,36.0700 -0.2866,36.0667 -0.2866,36.0667 -0.2833))',4326),
          'Nakuru','Nakuru Town East','nakuru',
          1.2,3.0,1800000,'negotiable',
          false,true,
          'Agricultural land with borehole. Fertile soil, suitable for farming or subdivision.')
       ON CONFLICT DO NOTHING`,
      [listing3Id, sellerId]
    );

    // Add some sample ratings and interests
    await client.query(
      `INSERT INTO listing_ratings (listing_id,user_id,stars)
       VALUES ($1,$2,4) ON CONFLICT DO NOTHING`,
      [listing1Id, buyerId]
    );
    await client.query(
      `INSERT INTO listing_ratings (listing_id,user_id,stars)
       VALUES ($1,$2,5) ON CONFLICT DO NOTHING`,
      [listing2Id, buyerId]
    );

    await client.query(
      `INSERT INTO listing_interests (listing_id,user_id)
       VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [listing1Id, buyerId]
    );
    await client.query(
      `INSERT INTO listing_interests (listing_id,user_id)
       VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [listing2Id, premiumId]
    );

    // Sample payment record for premium user
    await client.query(
      `INSERT INTO payments
         (user_id,provider,amount_ksh,currency,status,period,completed_at)
       VALUES ($1,'mpesa',500,'KES','completed','monthly',NOW())
       ON CONFLICT DO NOTHING`,
      [premiumId]
    );

    // Welcome notification
    for (const userId of [buyerId, premiumId, sellerId]) {
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body)
         VALUES ($1,'system','Welcome to Ardhi!',
           'Find your perfect plot or list your land on Kenya''s premier land marketplace.')`,
        [userId]
      );
    }

    await client.query('COMMIT');

    console.log('\n📋 Seed summary:');
    console.log('   Role              | Email                        | Password');
    console.log('   ─────────────────────────────────────────────────────────────');
    console.log('   Admin             | admin@ardhi.co.ke            | Admin@1234');
    console.log('   Individual Seller | seller@ardhi.co.ke           | Seller@1234');
    console.log('   Company Seller    | info@kenyalandco.co.ke       | Company@1234');
    console.log('   Free Buyer        | buyer@ardhi.co.ke            | Buyer@1234');
    console.log('   Premium Buyer     | premium@ardhi.co.ke          | Premium@1234');
    console.log('\n✅ Seeding complete!\n');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
};

seed();
