import multer from 'multer';
import path from 'path';
import { Request } from 'express';
import { badRequest } from '../utils/response';

const MAX_PHOTO_MB = 5;
const MAX_VIDEO_MB = 10;
const MAX_PHOTOS_PER_LISTING = 20;

const storage = multer.memoryStorage(); // store in memory then upload to S3

const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedImages = /\.(jpg|jpeg|png|webp)$/i;
  const allowedVideos = /\.(mp4|mov|3gp)$/i;
  const ext = path.extname(file.originalname);

  if (file.fieldname === 'photos' && allowedImages.test(ext)) {
    cb(null, true);
  } else if (file.fieldname === 'video' && allowedVideos.test(ext)) {
    cb(null, true);
  } else if (
    (file.fieldname === 'logo' || file.fieldname === 'passport_photo') &&
    allowedImages.test(ext)
  ) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type for field: ${file.fieldname}`));
  }
};

export const uploadListingMedia = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_VIDEO_MB * 1024 * 1024,
    files: MAX_PHOTOS_PER_LISTING + 1, // photos + 1 video
  },
}).fields([
  { name: 'photos', maxCount: MAX_PHOTOS_PER_LISTING },
  { name: 'video', maxCount: 1 },
]);

export const uploadProfilePhoto = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_PHOTO_MB * 1024 * 1024, files: 1 },
}).single('passport_photo');

export const uploadCompanyLogo = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_PHOTO_MB * 1024 * 1024, files: 1 },
}).single('logo');

export { MAX_PHOTO_MB, MAX_VIDEO_MB, MAX_PHOTOS_PER_LISTING };
