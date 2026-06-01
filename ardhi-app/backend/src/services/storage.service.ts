import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { v4 as uuid } from 'uuid';
import sharp from 'sharp';
import path from 'path';
import logger from '../config/logger';

const s3 = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  },
});

const BUCKET = process.env.AWS_BUCKET_NAME || 'ardhi-media';
const CDN = process.env.STORAGE_CDN_BASE_URL || `https://${BUCKET}.s3.amazonaws.com`;

export interface UploadResult {
  url: string;
  key: string;
  thumbnail_url?: string;
  thumbnail_key?: string;
  file_size_mb: number;
}

/** Upload a photo, auto-compress and create a thumbnail */
export const uploadPhoto = async (
  buffer: Buffer,
  originalName: string,
  folder: string
): Promise<UploadResult> => {
  const ext = path.extname(originalName).toLowerCase() || '.jpg';
  const key = `${folder}/${uuid()}${ext}`;
  const thumbKey = `${folder}/thumbs/${uuid()}${ext}`;

  // Compress original to max 1200px wide, 85% quality
  const compressed = await sharp(buffer)
    .resize({ width: 1200, withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();

  // Thumbnail 400px wide
  const thumb = await sharp(buffer)
    .resize({ width: 400, withoutEnlargement: true })
    .jpeg({ quality: 75 })
    .toBuffer();

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: compressed,
    ContentType: 'image/jpeg',
    CacheControl: 'max-age=31536000',
  }));

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: thumbKey,
    Body: thumb,
    ContentType: 'image/jpeg',
    CacheControl: 'max-age=31536000',
  }));

  return {
    url: `${CDN}/${key}`,
    key,
    thumbnail_url: `${CDN}/${thumbKey}`,
    thumbnail_key: thumbKey,
    file_size_mb: parseFloat((compressed.length / (1024 * 1024)).toFixed(2)),
  };
};

/** Upload a video file (no processing, stored as-is) */
export const uploadVideo = async (
  buffer: Buffer,
  originalName: string,
  folder: string
): Promise<UploadResult> => {
  const ext = path.extname(originalName).toLowerCase() || '.mp4';
  const key = `${folder}/videos/${uuid()}${ext}`;
  const contentType = ext === '.mp4' ? 'video/mp4' : ext === '.mov' ? 'video/quicktime' : 'video/3gpp';

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  }));

  return {
    url: `${CDN}/${key}`,
    key,
    file_size_mb: parseFloat((buffer.length / (1024 * 1024)).toFixed(2)),
  };
};

/** Delete an S3 object by key */
export const deleteFile = async (key: string): Promise<void> => {
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  } catch (err) {
    logger.error(`Failed to delete S3 object ${key}:`, err);
  }
};
