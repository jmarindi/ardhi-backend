import { db } from '../config/database';
import logger from '../config/logger';

export type NotificationType =
  | 'listing_live' | 'listing_expired' | 'listing_interest'
  | 'payment_success' | 'payment_failed'
  | 'subscription_expiring' | 'subscription_expired'
  | 'account_approved' | 'account_suspended' | 'system';

interface NotificationPayload {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Save a notification to DB and optionally push via FCM */
export const sendNotification = async (payload: NotificationPayload): Promise<void> => {
  try {
    await db.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, $2, $3, $4, $5)`,
      [payload.userId, payload.type, payload.title, payload.body,
       payload.data ? JSON.stringify(payload.data) : null]
    );

    // Get FCM token
    const { rows } = await db.query(
      'SELECT fcm_token FROM users WHERE id=$1', [payload.userId]
    );

    if (rows[0]?.fcm_token) {
      await pushToDevice(rows[0].fcm_token, payload.title, payload.body, payload.data);
    }
  } catch (err) {
    logger.error('sendNotification failed:', err);
  }
};

/** Firebase Cloud Messaging push (stubbed — add firebase-admin when keys are available) */
const pushToDevice = async (
  fcmToken: string,
  title: string,
  body: string,
  data?: Record<string, unknown>
): Promise<void> => {
  try {
    // When firebase-admin is initialised, use:
    // const { getMessaging } = await import('firebase-admin/messaging');
    // await getMessaging().send({ token: fcmToken, notification: { title, body }, data: data as any });
    logger.debug(`[FCM] → ${fcmToken.slice(0, 10)}… | ${title}`);
  } catch (err) {
    logger.error('FCM push failed:', err);
  }
};

// ─── Pre-built notification templates ─────────────────────────────────────────

export const notifyListingLive = (userId: string, listingId: string, county: string) =>
  sendNotification({
    userId, type: 'listing_live',
    title: 'Your listing is live!',
    body: `Your ${county} listing is now visible to buyers for 48 hours.`,
    data: { listing_id: listingId },
  });

export const notifyListingExpired = (userId: string, listingId: string) =>
  sendNotification({
    userId, type: 'listing_expired',
    title: 'Listing expired',
    body: 'Your listing has expired. Tap to reactivate it.',
    data: { listing_id: listingId },
  });

export const notifyNewInterest = (userId: string, listingId: string) =>
  sendNotification({
    userId, type: 'listing_interest',
    title: 'Someone is interested!',
    body: 'A buyer just expressed interest in your listing.',
    data: { listing_id: listingId },
  });

export const notifyPaymentSuccess = (userId: string, amountKsh: number, period: string) =>
  sendNotification({
    userId, type: 'payment_success',
    title: 'Payment received ✅',
    body: `KES ${amountKsh.toLocaleString()} received. Your ${period} premium access is now active.`,
  });

export const notifyPaymentFailed = (userId: string) =>
  sendNotification({
    userId, type: 'payment_failed',
    title: 'Payment failed',
    body: 'Your Mpesa payment could not be processed. Please try again.',
  });
