import { Request, Response } from 'express';
import * as MpesaService from '../services/mpesa.service';
import * as respond from '../utils/response';
import { db } from '../config/database';
import { SubscriptionPeriod } from '../models/types';
import logger from '../config/logger';

const PRICES: Record<string, Record<string, number>> = {
  monthly: { KES: Number(process.env.PREMIUM_MONTHLY_KES) || 500  },
  yearly:  { KES: Number(process.env.PREMIUM_YEARLY_KES)  || 4500 },
};

// ─── Mpesa: initiate subscription payment ─────────────────────────────────────

export const mpesaSubscribe = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;
    const { period, phone_number } = req.body as { period: SubscriptionPeriod; phone_number: string };

    if (!['monthly', 'yearly'].includes(period)) {
      respond.badRequest(res, 'period must be monthly or yearly');
      return;
    }

    const amount = PRICES[period].KES;
    const paymentId = await MpesaService.createPaymentRecord(userId, amount, period);

    const { checkoutRequestId } = await MpesaService.initiateStkPush(userId, {
      phone_number,
      amount,
      account_reference: 'ARDHI-PREMIUM',
      transaction_desc:  `Ardhi Premium ${period} subscription`,
    }, paymentId);

    respond.ok(res, {
      payment_id: paymentId,
      checkout_request_id: checkoutRequestId,
      amount_ksh: amount,
      message: 'Check your phone for the Mpesa prompt',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Payment initiation failed';
    respond.serverError(res, msg);
  }
};

// ─── Mpesa: callback from Safaricom ──────────────────────────────────────────

export const mpesaCallback = async (req: Request, res: Response): Promise<void> => {
  try {
    await MpesaService.handleMpesaCallback(req.body);
    // Safaricom expects a 200 with this body
    res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    logger.error('Mpesa callback error:', err);
    res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' }); // always 200 to Safaricom
  }
};

// ─── Mpesa: reactivate a specific listing ────────────────────────────────────

export const mpesaReactivateListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;
    const { listing_id, phone_number } = req.body;

    // Verify listing belongs to user
    const { rows } = await db.query(
      'SELECT id, seller_id, status FROM listings WHERE id=$1',
      [listing_id]
    );
    if (!rows[0]) { respond.notFound(res, 'Listing not found'); return; }
    if (rows[0].seller_id !== userId) { respond.forbidden(res); return; }
    if (!['expired', 'draft'].includes(rows[0].status)) {
      respond.badRequest(res, 'Only expired or draft listings can be reactivated'); return;
    }

    const amount = 100; // KES 100 flat fee to reactivate one listing
    const paymentId = await MpesaService.createPaymentRecord(userId, amount, 'monthly', listing_id);

    const { checkoutRequestId } = await MpesaService.initiateStkPush(userId, {
      phone_number,
      amount,
      account_reference: `ARDHI-${listing_id.slice(0,8).toUpperCase()}`,
      transaction_desc:  'Ardhi listing reactivation',
    }, paymentId);

    respond.ok(res, { payment_id: paymentId, checkout_request_id: checkoutRequestId });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed';
    respond.serverError(res, msg);
  }
};

// ─── Payment status check ─────────────────────────────────────────────────────

export const getPaymentStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await db.query(
      `SELECT p.id, p.status, p.amount_ksh, p.provider, p.completed_at, p.period,
              mt.mpesa_receipt, mt.result_desc
       FROM payments p
       LEFT JOIN mpesa_transactions mt ON mt.payment_id=p.id
       WHERE p.id=$1 AND p.user_id=$2`,
      [req.params.id, req.user!.sub]
    );
    if (!rows[0]) { respond.notFound(res, 'Payment not found'); return; }
    respond.ok(res, rows[0]);
  } catch {
    respond.serverError(res);
  }
};

// ─── Subscription info ────────────────────────────────────────────────────────

export const getSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM subscriptions WHERE user_id=$1',
      [req.user!.sub]
    );
    respond.ok(res, rows[0] || { tier: 'free' });
  } catch {
    respond.serverError(res);
  }
};

export const getPaymentHistory = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    const { rows } = await db.query(
      `SELECT p.*, mt.mpesa_receipt
       FROM payments p
       LEFT JOIN mpesa_transactions mt ON mt.payment_id=p.id
       WHERE p.user_id=$1
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user!.sub, limit, offset]
    );
    respond.ok(res, rows);
  } catch {
    respond.serverError(res);
  }
};
