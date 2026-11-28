import { z } from 'zod';

/** `audio` (sellers): flipbook background music. `cms` (admins only): banners, brand logos, category images, testimonial avatars. */
export const MEDIA_PURPOSES = [
  'product',
  'company',
  'avatar',
  'attachment',
  'cms',
  'audio',
] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

/** POST /media/sign */
export const signUploadSchema = z.object({ purpose: z.enum(MEDIA_PURPOSES) });

/**
 * Everything the client needs for a direct signed upload to Cloudinary:
 * POST `uploadUrl` as multipart with file, api_key, timestamp, folder, allowed_formats, signature.
 */
export const uploadSignatureSchema = z.object({
  uploadUrl: z.string(),
  cloudName: z.string(),
  apiKey: z.string(),
  timestamp: z.int(),
  folder: z.string(),
  allowedFormats: z.string(),
  signature: z.string(),
  maxFileBytes: z.int(),
  /** Unix seconds after which Cloudinary rejects the signature. */
  expiresAt: z.int(),
});
export type UploadSignature = z.output<typeof uploadSignatureSchema>;
