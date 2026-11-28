import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ERROR_CODES,
  JOB_NAMES,
  type MediaDeleteJob,
  MEDIA_RULES,
  type MediaPurpose,
  QUEUE_NAMES,
  type UploadSignature,
} from '@digimart/shared';
import { cloudinarySignature } from '@digimart/shared/server';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';
import { JobsQueue } from '../queue/jobs.queue';

/**
 * Cloudinary signed direct uploads (brief: signature issued by the API, upload goes straight
 * from the client to Cloudinary). Every upload lands in a folder owned by the caller, so
 * deletes can be authorised by folder prefix alone.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly jobs: JobsQueue,
  ) {}

  private root(): string {
    return this.env.CLOUDINARY_FOLDER ?? `digimart360/${this.env.APP_ENV}`;
  }

  private credentials() {
    const {
      CLOUDINARY_CLOUD_NAME: cloudName,
      CLOUDINARY_API_KEY: apiKey,
      CLOUDINARY_API_SECRET: apiSecret,
    } = this.env;
    if (!cloudName || !apiKey || !apiSecret) {
      throw new AppException(
        ERROR_CODES.MEDIA_UNAVAILABLE,
        'Uploads are not available right now.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { cloudName, apiKey, apiSecret };
  }

  /** Shared folder for admin-managed site content (banners, brands, categories). */
  cmsPrefix(): string {
    return `${this.root()}/cms/`;
  }

  /** Folders this user may upload to and delete from. */
  ownedPrefixes(user: AuthUser): string[] {
    const prefixes = [`${this.root()}/users/${user.id}/`];
    if (user.companyId) prefixes.push(`${this.root()}/companies/${user.companyId}/`);
    if (user.role === 'ADMIN') prefixes.push(this.cmsPrefix());
    return prefixes;
  }

  /** True when the image was uploaded with purpose "cms" (any admin may reuse it). */
  isCmsUpload(image: { url: string; publicId: string }): boolean {
    const cloud = this.env.CLOUDINARY_CLOUD_NAME;
    const sameCloud = !cloud || image.url.startsWith(`https://res.cloudinary.com/${cloud}/`);
    return (
      sameCloud &&
      !image.publicId.includes('..') &&
      this.publicIdFromUrl(image.url) === image.publicId &&
      image.publicId.startsWith(this.cmsPrefix())
    );
  }

  folderFor(user: AuthUser, purpose: MediaPurpose, now = Date.now()): string {
    if (purpose === 'cms') {
      if (user.role !== 'ADMIN') {
        throw new AppException(
          ERROR_CODES.FORBIDDEN,
          'Only admins can upload site content.',
          HttpStatus.FORBIDDEN,
        );
      }
      return `${this.cmsPrefix()}${new Date(now).toISOString().slice(0, 7)}`;
    }
    if (purpose === 'product' || purpose === 'company' || purpose === 'audio') {
      if (!user.companyId) {
        throw new AppException(
          ERROR_CODES.COMPANY_REQUIRED,
          'Create your company profile before uploading product or company images.',
          HttpStatus.FORBIDDEN,
        );
      }
      const folder = { product: 'products', company: 'profile', audio: 'flipbook' }[purpose];
      return `${this.root()}/companies/${user.companyId}/${folder}`;
    }
    return `${this.root()}/users/${user.id}/${purpose === 'avatar' ? 'avatar' : 'attachments'}`;
  }

  sign(user: AuthUser, purpose: MediaPurpose, now = Date.now()): UploadSignature {
    // Permission first (e.g. "cms" is admin-only), then availability.
    const folder = this.folderFor(user, purpose, now);
    const { cloudName, apiKey, apiSecret } = this.credentials();
    const timestamp = Math.floor(now / 1000);
    const formats =
      {
        attachment: MEDIA_RULES.ATTACHMENT_FORMATS,
        audio: MEDIA_RULES.AUDIO_FORMATS,
      }[purpose as 'attachment' | 'audio'] ?? MEDIA_RULES.IMAGE_FORMATS;
    const allowedFormats = formats.join(',');
    const resource =
      { attachment: 'auto', audio: 'video' }[purpose as 'attachment' | 'audio'] ?? 'image';
    const signature = cloudinarySignature(
      { timestamp, folder, allowed_formats: allowedFormats },
      apiSecret,
    );
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resource}/upload`,
      cloudName,
      apiKey,
      timestamp,
      folder,
      allowedFormats,
      signature,
      maxFileBytes: MEDIA_RULES.MAX_FILE_BYTES,
      expiresAt: timestamp + MEDIA_RULES.SIGNATURE_TTL_SECONDS,
    };
  }

  /** Queues deletion of an asset the user owns (by folder). The worker calls Cloudinary. */
  async remove(user: AuthUser, publicId: string): Promise<void> {
    this.credentials();
    const normalised = publicId.trim();
    if (
      normalised.includes('..') ||
      !this.ownedPrefixes(user).some((prefix) => normalised.startsWith(prefix))
    ) {
      throw new AppException(
        ERROR_CODES.MEDIA_FORBIDDEN,
        'You can only delete your own uploads.',
        HttpStatus.FORBIDDEN,
      );
    }
    const job: MediaDeleteJob = {
      publicId: normalised,
      resourceType: normalised.includes('/attachments/') ? 'raw' : 'image',
    };
    await this.jobs.enqueue(QUEUE_NAMES.MEDIA, JOB_NAMES.MEDIA_DELETE, job);
  }

  /** True when a URL/publicId pair was uploaded into one of the user's folders. */
  isOwnedUpload(user: AuthUser, attachment: { url: string; publicId: string }): boolean {
    const cloud = this.env.CLOUDINARY_CLOUD_NAME;
    const sameCloud = !cloud || attachment.url.startsWith(`https://res.cloudinary.com/${cloud}/`);
    return (
      sameCloud &&
      !attachment.publicId.includes('..') &&
      // The URL must actually point at that asset, not someone else's with a borrowed id.
      this.publicIdFromUrl(attachment.url) === attachment.publicId &&
      this.ownedPrefixes(user).some((prefix) => attachment.publicId.startsWith(prefix))
    );
  }

  /**
   * Public id of a Cloudinary delivery URL:
   * `https://res.cloudinary.com/{cloud}/{image|raw}/upload/[transformations/][v123/]{publicId}[.ext]`.
   * Returns null for other URLs.
   */
  publicIdFromUrl(url: string): string | null {
    const match = /^https:\/\/res\.cloudinary\.com\/[^/]+\/(image|raw|video)\/upload\/(.+)$/.exec(
      url,
    );
    if (!match?.[1] || !match[2]) return null;
    const segments = match[2].split('?')[0]!.split('/');
    // Drop leading transformation segments ("c_fill,w_200") and the version ("v1712345678").
    while (segments.length > 1 && /^(v\d+|[a-z]{1,3}_[^/]*)$/.test(segments[0]!)) segments.shift();
    const path = segments.join('/');
    return match[1] === 'raw' ? path : path.replace(/\.[a-z0-9]+$/i, '');
  }

  /**
   * Best-effort deletion of assets that are no longer referenced (replaced logos, removed
   * product images). Only ids inside this environment's root folder are touched, so seed and
   * demo images are never deleted. Never throws: cleanup must not fail the business action.
   */
  async cleanup(publicIds: Iterable<string | null | undefined>): Promise<void> {
    if (!this.env.CLOUDINARY_CLOUD_NAME) return;
    const root = `${this.root()}/`;
    const ids = [...new Set(publicIds)].filter(
      (id): id is string => typeof id === 'string' && id.startsWith(root) && !id.includes('..'),
    );
    for (const publicId of ids) {
      const job: MediaDeleteJob = {
        publicId,
        resourceType: publicId.includes('/attachments/') ? 'raw' : 'image',
      };
      await this.jobs
        .enqueue(QUEUE_NAMES.MEDIA, JOB_NAMES.MEDIA_DELETE, job)
        .catch((error: Error) =>
          this.logger.warn({ publicId, err: error.message }, 'Could not queue media cleanup'),
        );
    }
  }
}
