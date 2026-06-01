import { Response } from 'express';

export const ok = <T>(res: Response, data: T, message?: string) =>
  res.status(200).json({ success: true, message, data });

export const created = <T>(res: Response, data: T, message?: string) =>
  res.status(201).json({ success: true, message, data });

export const badRequest = (res: Response, message: string, errors?: string[]) =>
  res.status(400).json({ success: false, message, errors });

export const unauthorized = (res: Response, message = 'Unauthorized') =>
  res.status(401).json({ success: false, message });

export const forbidden = (res: Response, message = 'Forbidden') =>
  res.status(403).json({ success: false, message });

export const notFound = (res: Response, message = 'Not found') =>
  res.status(404).json({ success: false, message });

export const conflict = (res: Response, message: string) =>
  res.status(409).json({ success: false, message });

export const serverError = (res: Response, message = 'Internal server error') =>
  res.status(500).json({ success: false, message });

export const paginate = <T>(
  res: Response,
  data: T[],
  total: number,
  page: number,
  limit: number
) =>
  res.status(200).json({
    success: true,
    data,
    pagination: {
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit),
    },
  });
