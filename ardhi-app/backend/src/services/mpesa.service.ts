import axios from 'axios';
import dayjs from 'dayjs';
import { db } from '../config/database';
import logger from '../config/logger';
import { reactivateListing } from './listing.service';
import { MpesaStkPushRequest, MpesaCallbackBody, SubscriptionPeriod } from '../models/types';

const ENV = process.env.MPESA_ENVIRONMENT === 'production' ? 'production' : 'sandbox';
const BASE_URL =
  ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

const CONSUMER_KEY    = process.env.MPESA_CONSUMER_KEY    || '';
const CONSUMER_SECRET = process.env.MPESA_CONSUMER_SECRET || '';
const SHORTCODE       = process.env.MPESA_SHORTCODE       || '174379';
const PASSKEY         = process.env.MPESA_PASSKEY         || '';
const CALLBACK_URL    = process.env.MPESA_CALLBACK_URL    || '';

// ─── Access token ─────────────────────────────────────────────────────────────

let _cachedToken: string | null = null;
let _tokenExpiry: number = 0;

const getAccessToken = async (): Promise<string> => {
  if (_cachedToken && Date.now() < _tokenExpiry) return _cachedToken;

  const credentials = Buffer.from(`${CONSUMER_KEY}:${CONSUMER_SECRET}`).toString('base64');
  const { data } = await axios.get(`${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` },
  });

  _cachedToken = data.access_token;
  _tokenExpiry = Date.now() + (parseInt(data.expires_in) - 60) * 1000;
  return _cachedToken!;
};

// ─── STK Push ─────────────────────────────────────────────────────────────────

export const initiateStkPush = async (
  userId: string,
  req: MpesaStkPushRequest,
  paymentId: string
): Promise<{ checkoutRequestId: string; merchantRequestId: string }> => {
  const token = await getAccessToken();

  const timestamp = dayjs().format('YYYYMMDDHHmmss');
  const password = Buffer.from(`${SHORTCODE}${PASSKEY}${timestamp}`).toString('base64');

  // Format phone: 0712... → 254712...
  const phone = req.phone_number.replace(/^0/, '254').replace(/^\+/, '');

  const payload = {
    BusinessShortCode: SHORTCODE,
    Password: password,
    Timestamp: timestamp,
    TransactionType: 'CustomerPayBillOnline',
    Amount: Math.round(req.amount),
    PartyA: phone,
    PartyB: SHORTCODE,
    PhoneNumber: phone,
    CallBackURL: CALLBACK_URL,
    AccountReference: req.account_reference,
    TransactionDesc: req.transaction_desc,
  };

  const { data } = await axios.post(
    `${BASE_URL}/mpesa/stkpush/v1/processrequest`,
    payload,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (data.ResponseCode !== '0') {
    throw new Error(`Mpesa STK push failed: ${data.ResponseDescription}`);
  }

  // Store transaction record
  await db.query(
    `INSERT INTO mpesa_transactions
       (payment_id, checkout_request_id, merchant_request_id, phone_number, amount)
     VALUES ($1,$2,$3,$4,$5)`,
    [paymentId, data.CheckoutRequestID, data.MerchantRequestID, phone, req.amount]
  );

  return {
    checkoutRequestId: data.CheckoutRequestID,
    merchantRequestId: data.MerchantRequestID,
  };
};

// ─── Callback handler ─────────────────────────────────────────────────────────

export const handleMpesaCallback = async (body: MpesaCallbackBody): Promise<void> => {
  const cb = body.Body.stkCallback;
  const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = cb;

  const txRes = await db.query(
    'SELECT * FROM mpesa_transactions WHERE checkout_request_id=$1',
    [CheckoutRequestID]
  );

  if (!txRes.rows[0]) {
    logger.warn(`Mpesa callback: unknown CheckoutRequestID ${CheckoutRequestID}`);
    return;
  }

  const tx = txRes.rows[0];

  if (ResultCode !== 0) {
    // Payment failed
    await db.query(
      `UPDATE mpesa_transactions
       SET status='failed', result_code=$1, result_desc=$2, updated_at=NOW()
       WHERE checkout_request_id=$3`,
      [String(ResultCode), ResultDesc, CheckoutRequestID]
    );
    await db.query(
      `UPDATE payments SET status='failed', updated_at=NOW() WHERE id=$1`,
      [tx.payment_id]
    );
    return;
  }

  // Extract metadata
  const meta: Record<string, string | number> = {};
  CallbackMetadata?.Item.forEach((item) => { meta[item.Name] = item.Value; });

  const receipt    = meta['MpesaReceiptNumber'] as string;
  const txDate     = meta['TransactionDate'];

  await db.query(
    `UPDATE mpesa_transactions
     SET status='success', result_code='0', result_desc=$1,
         mpesa_receipt=$2, transaction_date=$3, updated_at=NOW()
     WHERE checkout_request_id=$4`,
    [ResultDesc, receipt, txDate ? dayjs(String(txDate), 'YYYYMMDDHHmmss').toDate() : null, CheckoutRequestID]
  );

  // Mark payment complete
  await db.query(
    `UPDATE payments
     SET status='completed', provider_reference=$1, completed_at=NOW(), updated_at=NOW()
     WHERE id=$2
     RETURNING user_id, listing_id, subscription_id, period`,
    [receipt, tx.payment_id]
  );

  const pmtRes = await db.query('SELECT * FROM payments WHERE id=$1', [tx.payment_id]);
  const pmt = pmtRes.rows[0];

  if (pmt.listing_id) {
    await reactivateListing(pmt.listing_id);
  }

  if (pmt.subscription_id) {
    await activateSubscription(pmt.user_id, pmt.period as SubscriptionPeriod);
  }

  logger.info(`Mpesa payment ${receipt} completed for user ${pmt.user_id}`);
};

// ─── Subscription activation ──────────────────────────────────────────────────

export const activateSubscription = async (
  userId: string,
  period: SubscriptionPeriod
): Promise<void> => {
  const months = period === 'yearly' ? 12 : 1;
  const expiresAt = dayjs().add(months, 'month').toDate();

  await db.transaction(async (client) => {
    await client.query(
      `INSERT INTO subscriptions (user_id, tier, period, started_at, expires_at, auto_renew)
       VALUES ($1,'premium',$2,NOW(),$3,false)
       ON CONFLICT (user_id)
       DO UPDATE SET tier='premium', period=$2, started_at=NOW(), expires_at=$3, updated_at=NOW()`,
      [userId, period, expiresAt]
    );
    await client.query(
      `UPDATE users
       SET subscription_tier='premium', subscription_expires_at=$1
       WHERE id=$2`,
      [expiresAt, userId]
    );
  });
};

// ─── Create pending payment record ────────────────────────────────────────────

export const createPaymentRecord = async (
  userId: string,
  amountKsh: number,
  period: SubscriptionPeriod,
  listingId?: string
): Promise<string> => {
  // Upsert subscription row first
  const subRes = await db.query(
    `INSERT INTO subscriptions (user_id, tier) VALUES ($1,'free')
     ON CONFLICT (user_id) DO UPDATE SET updated_at=NOW()
     RETURNING id`,
    [userId]
  );

  const { rows } = await db.query(
    `INSERT INTO payments
       (user_id, listing_id, subscription_id, provider, amount_ksh, currency, status, period)
     VALUES ($1,$2,$3,'mpesa',$4,'KES','pending',$5)
     RETURNING id`,
    [userId, listingId || null, subRes.rows[0].id, amountKsh, period]
  );
  return rows[0].id;
};
