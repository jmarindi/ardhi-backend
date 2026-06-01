import { Request, Response } from 'express';
import * as AuthService from '../services/auth.service';
import * as respond from '../utils/response';
import logger from '../config/logger';

export const registerBuyer = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await AuthService.registerBuyer(req.body);
    respond.created(res, result, 'Account created successfully');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    if (msg.includes('already')) respond.conflict(res, msg);
    else respond.serverError(res, msg);
  }
};

export const registerIndividualSeller = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await AuthService.registerIndividualSeller(req.body);
    respond.created(res, result, 'Seller account created');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    if (msg.includes('already') || msg.includes('registered')) respond.conflict(res, msg);
    else respond.serverError(res, msg);
  }
};

export const registerCompanySeller = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await AuthService.registerCompanySeller(req.body);
    respond.created(res, result, 'Company account created');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    if (msg.includes('already') || msg.includes('registered')) respond.conflict(res, msg);
    else respond.serverError(res, msg);
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email_or_phone, password } = req.body;
    const ip = req.ip;
    const device = req.headers['user-agent'];
    const result = await AuthService.login(email_or_phone, password, device, ip);
    respond.ok(res, result, 'Login successful');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Login failed';
    if (msg === 'Invalid credentials') respond.unauthorized(res, msg);
    else if (msg === 'Account suspended') respond.forbidden(res, msg);
    else respond.serverError(res, msg);
  }
};

export const refresh = async (req: Request, res: Response): Promise<void> => {
  try {
    const { refresh_token } = req.body;
    if (!refresh_token) { respond.badRequest(res, 'refresh_token required'); return; }
    const tokens = await AuthService.refreshTokens(refresh_token);
    respond.ok(res, tokens, 'Tokens refreshed');
  } catch {
    respond.unauthorized(res, 'Invalid or expired refresh token');
  }
};

export const logout = async (req: Request, res: Response): Promise<void> => {
  try {
    const { refresh_token } = req.body;
    if (refresh_token) await AuthService.logout(refresh_token);
    respond.ok(res, null, 'Logged out');
  } catch {
    respond.ok(res, null, 'Logged out');
  }
};

export const requestPasswordReset = async (req: Request, res: Response): Promise<void> => {
  try {
    const token = await AuthService.requestPasswordReset(req.body.email);
    // In production: send token via email (SendGrid)
    logger.info(`Password reset token for ${req.body.email}: ${token}`);
    respond.ok(res, null, 'If that email exists, a reset link has been sent');
  } catch {
    respond.ok(res, null, 'If that email exists, a reset link has been sent');
  }
};

export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token, new_password } = req.body;
    await AuthService.resetPassword(token, new_password);
    respond.ok(res, null, 'Password reset successful');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Reset failed';
    respond.badRequest(res, msg);
  }
};
