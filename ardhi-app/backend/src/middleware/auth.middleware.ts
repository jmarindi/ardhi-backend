import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/auth';
import { unauthorized, forbidden } from '../utils/response';
import { UserRole, SubscriptionTier, JWTPayload } from '../models/types';
import { db } from '../config/database';

// Augment Express Request
declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
    }
  }
}

/** Verify JWT and attach user payload to request */
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      unauthorized(res, 'No token provided');
      return;
    }

    const token = header.split(' ')[1];
    const payload = verifyAccessToken(token);

    // Confirm user is still active in DB (not suspended/deleted)
    const result = await db.query(
      'SELECT id, role, subscription_tier, is_active FROM users WHERE id = $1',
      [payload.sub]
    );

    if (!result.rows[0] || !result.rows[0].is_active) {
      unauthorized(res, 'Account not found or suspended');
      return;
    }

    // Always use fresh role + tier from DB (subscription may have changed)
    req.user = {
      sub: payload.sub,
      role: result.rows[0].role as UserRole,
      tier: result.rows[0].subscription_tier as SubscriptionTier,
    };

    next();
  } catch {
    unauthorized(res, 'Invalid or expired token');
  }
};

/** Require specific roles (at least one must match) */
export const requireRoles =
  (...roles: UserRole[]) =>
  (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      unauthorized(res);
      return;
    }
    if (!roles.includes(req.user.role)) {
      forbidden(res, `Requires one of: ${roles.join(', ')}`);
      return;
    }
    next();
  };

/** Require premium subscription */
export const requirePremium = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    unauthorized(res);
    return;
  }
  if (req.user.role === 'admin') {
    next();
    return;
  }
  if (req.user.tier !== 'premium') {
    forbidden(res, 'Premium subscription required');
    return;
  }
  next();
};

/** Admin only */
export const requireAdmin = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user || req.user.role !== 'admin') {
    forbidden(res, 'Admin access required');
    return;
  }
  next();
};

/** Seller only (individual or company) */
export const requireSeller = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    unauthorized(res);
    return;
  }
  const sellerRoles: UserRole[] = ['seller_individual', 'seller_company', 'admin'];
  if (!sellerRoles.includes(req.user.role)) {
    forbidden(res, 'Seller account required');
    return;
  }
  next();
};
