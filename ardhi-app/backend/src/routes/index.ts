import { Router } from 'express';
import * as AuthCtrl    from '../controllers/auth.controller';
import * as ListCtrl    from '../controllers/listing.controller';
import * as PayCtrl     from '../controllers/payment.controller';
import * as UserCtrl    from '../controllers/user.controller';
import {
  authenticate,
  requireSeller,
  requireAdmin,
  requirePremium,
} from '../middleware/auth.middleware';
import {
  uploadListingMedia,
  uploadProfilePhoto,
  uploadCompanyLogo,
} from '../middleware/upload.middleware';
import {
  validateRegisterBuyer,
  validateRegisterIndividual,
  validateRegisterCompany,
  validateLogin,
  validateCreateListing,
  validateRating,
  validateMpesaSubscription,
  validateUUIDParam,
} from '../middleware/validation.middleware';

const router = Router();

// =============================================================================
// AUTH  /api/auth
// =============================================================================

const auth = Router();

auth.post('/register/buyer',             validateRegisterBuyer,      AuthCtrl.registerBuyer);
auth.post('/register/seller/individual', validateRegisterIndividual, AuthCtrl.registerIndividualSeller);
auth.post('/register/seller/company',    validateRegisterCompany,    AuthCtrl.registerCompanySeller);
auth.post('/login',                      validateLogin,              AuthCtrl.login);
auth.post('/refresh',                  AuthCtrl.refresh);
auth.post('/logout',                   AuthCtrl.logout);
auth.post('/password/request-reset',   AuthCtrl.requestPasswordReset);
auth.post('/password/reset',           AuthCtrl.resetPassword);

router.use('/auth', auth);

// =============================================================================
// USERS  /api/users
// =============================================================================

const users = Router();
users.use(authenticate);

// Profile
users.get('/me',                         UserCtrl.getProfile);
users.put('/me/individual',              UserCtrl.updateIndividualProfile);
users.put('/me/company',                 UserCtrl.updateCompanyProfile);
users.post('/me/passport-photo',         uploadProfilePhoto, UserCtrl.uploadPassportPhoto);
users.post('/me/company-logo',           uploadCompanyLogo,  UserCtrl.uploadCompanyLogo);
users.put('/me/fcm-token',              UserCtrl.updateFcmToken);

// Notifications
users.get('/me/notifications',           UserCtrl.getNotifications);
users.put('/me/notifications/read',      UserCtrl.markNotificationsRead);

// Admin-only: user management
users.get(  '/admin/stats',              requireAdmin, UserCtrl.adminGetStats);
users.get(  '/admin/users',              requireAdmin, UserCtrl.adminListUsers);
users.put(  '/admin/users/:id/suspend',  requireAdmin, UserCtrl.adminSuspendUser);
users.put(  '/admin/users/:id/activate', requireAdmin, UserCtrl.adminActivateUser);
users.get(  '/admin/audit-log',          requireAdmin, UserCtrl.adminGetAuditLog);

router.use('/users', users);

// =============================================================================
// LISTINGS  /api/listings
// =============================================================================

const listings = Router();

// Public (no auth required — but optional auth for tier-aware responses)
listings.get('/',    (req, res, next) => {
  // Auth is optional: attach user if token present, continue regardless
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    authenticate(req, res, next);
  } else {
    next();
  }
}, ListCtrl.getListings);

listings.get('/:id', (req, res, next) => {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) authenticate(req, res, next);
  else next();
}, ListCtrl.getListing);

// Authenticated routes
listings.use(authenticate);

listings.get('/my/all',           requireSeller, ListCtrl.getMyListings);

listings.post('/',
  requireSeller,
  uploadListingMedia,
  validateCreateListing,
  ListCtrl.createListing
);

listings.post('/:id/media',
  validateUUIDParam,
  requireSeller,
  uploadListingMedia,
  ListCtrl.uploadMedia
);

listings.put('/:id',              validateUUIDParam, requireSeller, ListCtrl.updateListing);
listings.put('/:id/sold',         validateUUIDParam, requireSeller, ListCtrl.markSold);

// Buyer actions
listings.post('/:id/interest',    validateUUIDParam, ListCtrl.toggleInterest);
listings.post('/:id/rate',        validateUUIDParam, validateRating, ListCtrl.rateListing);

router.use('/listings', listings);

// =============================================================================
// PAYMENTS  /api/payments
// =============================================================================

const payments = Router();

// Mpesa callback (no auth — Safaricom calls this directly)
payments.post('/mpesa/callback', PayCtrl.mpesaCallback);

// Authenticated payment routes
payments.use(authenticate);

payments.post('/mpesa/subscribe',          validateMpesaSubscription, PayCtrl.mpesaSubscribe);
payments.post('/mpesa/reactivate-listing', requireSeller, PayCtrl.mpesaReactivateListing);
payments.get('/status/:id',                PayCtrl.getPaymentStatus);
payments.get('/subscription',              PayCtrl.getSubscription);
payments.get('/history',                   PayCtrl.getPaymentHistory);

router.use('/payments', payments);

// =============================================================================
// ADMIN LISTINGS  /api/admin/listings
// =============================================================================

const adminListings = Router();
adminListings.use(authenticate, requireAdmin);

adminListings.get('/', async (req, res) => {
  const { db } = await import('../config/database');
  const page  = Number(req.query.page)  || 1;
  const limit = Number(req.query.limit) || 50;
  const offset = (page - 1) * limit;
  const status = req.query.status as string;

  const where = status ? `WHERE l.status=$3` : '';
  const params = status
    ? [limit, offset, status]
    : [limit, offset];

  const { rows } = await db.query(
    `SELECT l.id, l.county, l.price_ksh, l.status, l.area_acres,
            l.created_at, l.view_count, l.interest_count,
            COALESCE(ip.full_name, cp.company_name) AS seller_name,
            u.email AS seller_email
     FROM listings l
     JOIN users u ON u.id=l.seller_id
     LEFT JOIN individual_profiles ip ON ip.user_id=u.id
     LEFT JOIN company_profiles    cp ON cp.user_id=u.id
     ${where}
     ORDER BY l.created_at DESC
     LIMIT $1 OFFSET $2`,
    params
  );
  res.json({ success: true, data: rows });
});

adminListings.put('/:id/suspend', async (req, res) => {
  const { db } = await import('../config/database');
  await db.query(`UPDATE listings SET status='suspended' WHERE id=$1`, [req.params.id]);
  await db.query(
    `INSERT INTO admin_audit_log (admin_id,action,target_type,target_id,after_data)
     VALUES ($1,'suspend_listing','listing',$2,$3)`,
    [req.user!.sub, req.params.id, JSON.stringify({ reason: req.body.reason })]
  );
  res.json({ success: true, message: 'Listing suspended' });
});

adminListings.put('/:id/restore', async (req, res) => {
  const { db } = await import('../config/database');
  await db.query(`UPDATE listings SET status='live' WHERE id=$1`, [req.params.id]);
  res.json({ success: true, message: 'Listing restored' });
});

adminListings.delete('/:id', async (req, res) => {
  const { db } = await import('../config/database');
  await db.query(`DELETE FROM listings WHERE id=$1`, [req.params.id]);
  res.json({ success: true, message: 'Listing deleted' });
});

router.use('/admin/listings', adminListings);

// ── Admin payments  /api/admin/payments ──────────────────────────────────────
const adminPayments = Router();
adminPayments.use(authenticate, requireAdmin);

adminPayments.get('/', async (req, res) => {
  const { db } = await import('../config/database');
  const page  = Number(req.query.page)  || 1;
  const limit = Number(req.query.limit) || 50;
  const offset = (page - 1) * limit;
  const { rows } = await db.query(
    `SELECT p.id, p.amount_ksh, p.provider, p.status, p.period, p.created_at,
            u.email
     FROM payments p
     JOIN users u ON u.id = p.user_id
     ORDER BY p.created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  res.json({ success: true, data: rows });
});

router.use('/admin/payments', adminPayments);

export default router;
