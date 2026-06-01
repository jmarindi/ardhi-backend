import { Request, Response } from 'express';
import * as UserService from '../services/user.service';
import * as respond from '../utils/response';

// ─── My profile ───────────────────────────────────────────────────────────────

export const getProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const profile = await UserService.getMyProfile(req.user!.sub);
    if (!profile) { respond.notFound(res, 'User not found'); return; }
    respond.ok(res, profile);
  } catch {
    respond.serverError(res);
  }
};

export const updateIndividualProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    await UserService.updateIndividualProfile(req.user!.sub, req.body);
    respond.ok(res, null, 'Profile updated');
  } catch {
    respond.serverError(res);
  }
};

export const updateCompanyProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    await UserService.updateCompanyProfile(req.user!.sub, req.body);
    respond.ok(res, null, 'Company profile updated');
  } catch {
    respond.serverError(res);
  }
};

export const uploadPassportPhoto = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) { respond.badRequest(res, 'No file uploaded'); return; }
    const url = await UserService.uploadPassportPhoto(req.user!.sub, req.file);
    respond.ok(res, { url }, 'Photo uploaded');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    respond.serverError(res, msg);
  }
};

export const uploadCompanyLogo = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) { respond.badRequest(res, 'No file uploaded'); return; }
    const url = await UserService.uploadCompanyLogo(req.user!.sub, req.file);
    respond.ok(res, { url }, 'Logo uploaded');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    respond.serverError(res, msg);
  }
};

export const updateFcmToken = async (req: Request, res: Response): Promise<void> => {
  try {
    const { fcm_token } = req.body;
    if (!fcm_token) { respond.badRequest(res, 'fcm_token required'); return; }
    await UserService.updateFcmToken(req.user!.sub, fcm_token);
    respond.ok(res, null, 'FCM token updated');
  } catch {
    respond.serverError(res);
  }
};

// ─── Notifications ────────────────────────────────────────────────────────────

export const getNotifications = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = Number(req.query.page) || 1;
    const result = await UserService.getNotifications(req.user!.sub, page);
    respond.ok(res, result);
  } catch {
    respond.serverError(res);
  }
};

export const markNotificationsRead = async (req: Request, res: Response): Promise<void> => {
  try {
    const ids = req.body.ids as string[] | undefined;
    await UserService.markNotificationsRead(req.user!.sub, ids);
    respond.ok(res, null, 'Marked as read');
  } catch {
    respond.serverError(res);
  }
};

// ─── Admin ────────────────────────────────────────────────────────────────────

export const adminGetStats = async (_req: Request, res: Response): Promise<void> => {
  try {
    const stats = await UserService.adminGetStats();
    respond.ok(res, stats);
  } catch {
    respond.serverError(res);
  }
};

export const adminListUsers = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await UserService.adminListUsers(
      Number(req.query.page) || 1,
      Number(req.query.limit) || 50,
      req.query.role as string,
      req.query.tier as string,
      req.query.search as string
    );
    respond.ok(res, result);
  } catch {
    respond.serverError(res);
  }
};

export const adminSuspendUser = async (req: Request, res: Response): Promise<void> => {
  try {
    await UserService.adminSuspendUser(req.user!.sub, req.params.id, req.body.reason || '');
    respond.ok(res, null, 'User suspended');
  } catch {
    respond.serverError(res);
  }
};

export const adminActivateUser = async (req: Request, res: Response): Promise<void> => {
  try {
    await UserService.adminActivateUser(req.user!.sub, req.params.id);
    respond.ok(res, null, 'User activated');
  } catch {
    respond.serverError(res);
  }
};

export const adminGetAuditLog = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await UserService.adminGetAuditLog(
      Number(req.query.page) || 1,
      Number(req.query.limit) || 50
    );
    respond.ok(res, result);
  } catch {
    respond.serverError(res);
  }
};
