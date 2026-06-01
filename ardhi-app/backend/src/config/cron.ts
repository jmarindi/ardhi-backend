import cron from 'node-cron';
import { expireStaleListings } from '../services/listing.service';
import { db } from '../config/database';
import logger from '../config/logger';

/**
 * Run every 15 minutes: expire free listings whose TTL has passed
 */
export const startListingExpiryCron = () => {
  cron.schedule('*/15 * * * *', async () => {
    try {
      const count = await expireStaleListings();
      if (count > 0) logger.info(`[CRON] Expired ${count} listings`);
    } catch (err) {
      logger.error('[CRON] expireStaleListings failed:', err);
    }
  });
  logger.info('✅ Listing expiry cron started (every 15 min)');
};

/**
 * Run daily at midnight: downgrade users whose premium subscription expired
 */
export const startSubscriptionExpiryCron = () => {
  cron.schedule('0 0 * * *', async () => {
    try {
      const { rows } = await db.query(
        `UPDATE users
         SET subscription_tier='free', subscription_expires_at=NULL
         WHERE subscription_tier='premium'
           AND subscription_expires_at < NOW()
         RETURNING id, email`
      );

      await db.query(
        `UPDATE subscriptions
         SET tier='free'
         WHERE tier='premium'
           AND expires_at < NOW()`
      );

      // Create expiry notifications
      for (const user of rows) {
        await db.query(
          `INSERT INTO notifications
             (user_id, type, title, body)
           VALUES ($1,'subscription_expired','Premium Expired',
             'Your Ardhi Premium subscription has expired. Renew to keep accessing all features.')`,
          [user.id]
        );
      }

      if (rows.length > 0)
        logger.info(`[CRON] Downgraded ${rows.length} expired premium users`);
    } catch (err) {
      logger.error('[CRON] subscriptionExpiry failed:', err);
    }
  });
  logger.info('✅ Subscription expiry cron started (daily midnight)');
};

/**
 * Run daily at 9am: warn users whose premium expires in 3 days
 */
export const startSubscriptionWarningCron = () => {
  cron.schedule('0 9 * * *', async () => {
    try {
      const { rows } = await db.query(
        `SELECT id FROM users
         WHERE subscription_tier='premium'
           AND subscription_expires_at BETWEEN NOW() AND NOW() + INTERVAL '3 days'`
      );

      for (const user of rows) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, body)
           VALUES ($1,'subscription_expiring','Premium Expiring Soon',
             'Your Ardhi Premium subscription expires in 3 days. Renew now to avoid losing access.')
           ON CONFLICT DO NOTHING`,
          [user.id]
        );
      }

      if (rows.length > 0)
        logger.info(`[CRON] Sent expiry warnings to ${rows.length} users`);
    } catch (err) {
      logger.error('[CRON] subscriptionWarning failed:', err);
    }
  });
  logger.info('✅ Subscription warning cron started (daily 9am)');
};

export const startAllCrons = () => {
  startListingExpiryCron();
  startSubscriptionExpiryCron();
  startSubscriptionWarningCron();
};
