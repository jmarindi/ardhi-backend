import { body, param, validationResult } from 'express-validator';
import { Request, Response, NextFunction } from 'express';

/** Run after validators, returns 400 if any fail */
export const validate = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((e) => e.msg),
    });
    return;
  }
  next();
};

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const validateRegisterBuyer = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('phone').matches(/^\+?254[0-9]{9}$/).withMessage('Valid Kenyan phone number required (e.g. +254712345678)'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password must contain an uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain a number'),
  validate,
];

export const validateRegisterIndividual = [
  body('email').isEmail().normalizeEmail(),
  body('phone').matches(/^\+?254[0-9]{9}$/),
  body('password').isLength({ min: 8 }),
  body('full_name').trim().isLength({ min: 3, max: 255 }).withMessage('Full name required'),
  body('date_of_birth').isDate().withMessage('Valid date of birth required (YYYY-MM-DD)'),
  body('national_id').trim().isLength({ min: 5, max: 20 }).withMessage('National ID required'),
  body('current_location').trim().notEmpty().withMessage('Current location required'),
  body('permanent_address').trim().notEmpty().withMessage('Permanent address required'),
  validate,
];

export const validateRegisterCompany = [
  body('email').isEmail().normalizeEmail(),
  body('phone').matches(/^\+?254[0-9]{9}$/),
  body('password').isLength({ min: 8 }),
  body('company_name').trim().isLength({ min: 2, max: 255 }).withMessage('Company name required'),
  body('telephone').trim().notEmpty().withMessage('Telephone required'),
  body('official_address').trim().notEmpty().withMessage('Official address required'),
  body('official_email').isEmail().withMessage('Valid official email required'),
  body('contact_person').trim().notEmpty().withMessage('Contact person required'),
  body('company_size').isIn(['1-10','11-50','51-200','201-500','500+']).withMessage('Invalid company size'),
  body('registration_number').trim().notEmpty().withMessage('Registration number required'),
  validate,
];

export const validateLogin = [
  body('email_or_phone').trim().notEmpty().withMessage('Email or phone required'),
  body('password').notEmpty().withMessage('Password required'),
  validate,
];

// ─── Listing ──────────────────────────────────────────────────────────────────

export const validateCreateListing = [
  body('ownership_type').isIn(['owner','agent']).withMessage('ownership_type must be owner or agent'),
  body('boundary').isArray({ min: 3 }).withMessage('boundary must be an array of at least 3 GPS points'),
  body('boundary.*.lat').isFloat({ min: -4.7, max: 5.0 }).withMessage('Each point needs valid lat (Kenya range)'),
  body('boundary.*.lng').isFloat({ min: 33.9, max: 41.9 }).withMessage('Each point needs valid lng (Kenya range)'),
  body('land_registry').notEmpty().withMessage('land_registry required'),
  body('price_ksh').isInt({ min: 1 }).withMessage('price_ksh must be a positive integer'),
  body('payment_plan').isIn(['cash','installments','negotiable']).withMessage('Invalid payment_plan'),
  body('has_electricity').isBoolean().withMessage('has_electricity must be boolean'),
  body('has_water').isBoolean().withMessage('has_water must be boolean'),
  body('extra_details').optional().isLength({ max: 300 }).withMessage('extra_details max 300 chars'),
  validate,
];

export const validateRating = [
  body('stars').isInt({ min: 1, max: 5 }).withMessage('stars must be 1–5'),
  validate,
];

// ─── Payment ──────────────────────────────────────────────────────────────────

export const validateMpesaSubscription = [
  body('period').isIn(['monthly','yearly']).withMessage('period must be monthly or yearly'),
  body('phone_number').matches(/^\+?254[0-9]{9}$/).withMessage('Valid Mpesa number required'),
  validate,
];

// ─── Param UUIDs ──────────────────────────────────────────────────────────────

export const validateUUIDParam = [
  param('id').isUUID().withMessage('Invalid ID format'),
  validate,
];
