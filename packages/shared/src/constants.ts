export const APP_NAME = 'Digimart 360';
export const APP_TAGLINE = 'Your Gateway to Global Trade';

/** Path prefix and version of the public REST API. Breaking changes go to v2. */
export const API_PREFIX = 'api';
export const API_VERSION = '1';
export const API_BASE_PATH = `/${API_PREFIX}/v${API_VERSION}`;

export const PAGINATION = {
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 50,
} as const;

export const USER_ROLES = ['BUYER', 'SELLER', 'ADMIN'] as const;
export const CLIENT_PLATFORMS = ['WEB', 'ANDROID', 'IOS'] as const;
export type ClientPlatform = (typeof CLIENT_PLATFORMS)[number];
export type UserRole = (typeof USER_ROLES)[number];

export const REQUEST_ID_HEADER = 'x-request-id';

/** Redis cache keys shared by the API (reads) and the worker (invalidation). */
export const CACHE_KEYS = {
  HOME: 'cache:home:v1',
} as const;
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

/** BullMQ queues. The API produces jobs, the worker consumes them. */
export const QUEUE_NAMES = {
  SYSTEM: 'system',
  EMAIL: 'email',
  NOTIFICATIONS: 'notifications',
  LEADS: 'leads',
  MEDIA: 'media',
  BILLING: 'billing',
  SITES: 'sites',
  SEARCH: 'search',
  CRM: 'crm',
} as const;
export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const JOB_NAMES = {
  SYSTEM_PING: 'system.ping',
  EMAIL_OTP: 'email.otp',
  NOTIFICATION_DISPATCH: 'notification.dispatch',
  LEADS_MATCH_DIGEST: 'leads.match-digest',
  /** A buy lead went live: rank matching sellers and notify them (ADR-0016). */
  LEADS_MATCH: 'leads.match',
  MEDIA_DELETE: 'media.delete',
  /** Fetch photo links from a bulk upload into Cloudinary and attach them to a product (ADR-0025). */
  PRODUCT_IMAGES_IMPORT: 'product.images-import',
  BILLING_INVOICE_EMAIL: 'billing.invoice-email',
  BILLING_DAILY: 'billing.daily',
  /** Check DNS for custom domains still waiting for verification (ADR-0019). */
  SITES_VERIFY_DOMAINS: 'sites.verify-domains',
  /** Copy rows changed since the last run into the search index (ADR-0020). */
  SEARCH_SYNC: 'search.sync',
  /** Remove index entries that no longer match a public row. */
  SEARCH_RECONCILE: 'search.reconcile',
  /** Forget the sync position and rebuild every index from the database. */
  SEARCH_REINDEX: 'search.reindex',
  /** Smart TeleCRM (ADR-0028): collect new customer facts, then score the pending events. */
  CRM_TICK: 'crm.tick',
  /** Daily: inactivity deductions, expiry signals. */
  CRM_DAILY: 'crm.daily',
  /** Admin-triggered: create leads for existing customers, without scores or alerts. */
  CRM_HISTORICAL_SYNC: 'crm.historical-sync',
} as const;

/** Payload of JOB_NAMES.LEADS_MATCH. */
export interface LeadMatchJob {
  requirementId: string;
}

/** Payload of JOB_NAMES.BILLING_INVOICE_EMAIL: the worker renders the PDF and emails it. */
export interface InvoiceEmailJob {
  invoiceId: string;
}

/** Payload of JOB_NAMES.EMAIL_OTP. Contains the plain code, so the job is removed on completion. */
export interface EmailOtpJob {
  to: string;
  code: string;
  expiresInMinutes: number;
}

/** Default retry policy for every job: 5 attempts, exponential backoff starting at 5s. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
} as const;

/** Auth rules (ADR-0004). The API enforces them; clients use them for UX (timers, hints). */
export const AUTH_RULES = {
  OTP_LENGTH: 6,
  OTP_TTL_MINUTES: 10,
  OTP_RESEND_SECONDS: 60,
  OTP_MAX_ATTEMPTS: 5,
  OTP_MAX_PER_HOUR: 5,
  PASSWORD_MIN_LENGTH: 8,
  PASSWORD_MAX_LENGTH: 128,
  /** Wrong passwords in a row before password sign-in pauses (email code still works). */
  PASSWORD_MAX_FAILURES: 5,
  PASSWORD_LOCK_MINUTES: 15,
  ACCESS_TOKEN_TTL_SECONDS: 15 * 60,
  REFRESH_TOKEN_TTL_DAYS: 30,
  /** A just-rotated refresh token presented again within this window is a race, not theft. */
  REFRESH_REUSE_GRACE_SECONDS: 30,
} as const;

export const NOTIFICATION_TYPES = [
  'ENQUIRY_NEW',
  'QUOTATION_NEW',
  'QUOTATION_UPDATED',
  'MESSAGE_NEW',
  'BUY_LEAD_MATCH',
  'ACCOUNT',
  'SYSTEM',
  'BILLING',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNELS = ['email', 'inApp', 'push', 'whatsapp'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/**
 * Payload of JOB_NAMES.NOTIFICATION_DISPATCH. The API decides *what* to say; the worker
 * decides *how* (channels, preferences) and renders the email. Either a user id or, for
 * guest buyers, an email address must be present.
 */
export interface NotificationJob {
  userId?: string | null;
  /** Guest recipient (no account yet): email channel only. */
  email?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  /** Path inside the web app, e.g. "/messages/abc". */
  link?: string | null;
  /** Extra label/value lines for the email body. */
  details?: [label: string, value: string][];
  ctaLabel?: string;
  /** In-app only (the email went out separately, e.g. an invoice with its PDF). */
  inAppOnly?: boolean;
}

/** Payload of JOB_NAMES.MEDIA_DELETE. */
export interface MediaDeleteJob {
  publicId: string;
  resourceType: 'image' | 'raw';
}

/** Payload of JOB_NAMES.PRODUCT_IMAGES_IMPORT. */
export interface ProductImagesImportJob {
  productId: string;
  companyId: string;
  /** The seller who ran the upload; told in-app when a link could not be fetched. */
  userId: string;
  /** Public https links, already checked by the API. */
  urls: string[];
}

/** Limits for lead features. Buy-lead unlocks cost credits: see BILLING_RULES (ADR-0014). */
export const LEAD_RULES = {
  /** Enquiries a signed-in buyer may send per day. */
  DAILY_ENQUIRIES: 30,
  /** At most one new-message email per recipient per thread in this window. */
  MESSAGE_EMAIL_COOLDOWN_SECONDS: 10 * 60,
  QUOTATION_MAX_ITEMS: 20,
} as const;

/** Upload rules for Cloudinary signed uploads (also enforced client-side). */
export const MEDIA_RULES = {
  MAX_FILE_BYTES: 5 * 1024 * 1024,
  IMAGE_FORMATS: ['jpg', 'jpeg', 'png', 'webp'],
  ATTACHMENT_FORMATS: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  AUDIO_FORMATS: ['mp3', 'm4a', 'ogg', 'wav'],
  SIGNATURE_TTL_SECONDS: 3600,
} as const;

/** Seller catalogue limits (plan-based limits replace the product cap in Phase 3). */
export const SELLER_RULES = {
  MAX_PRODUCT_IMAGES: 10,
  MAX_PRODUCT_SPECS: 30,
  MAX_PRODUCTS_PER_COMPANY: 1000,
  MAX_EXPORT_COUNTRIES: 60,
  /** Saved products + saved suppliers per user. */
  MAX_SAVED_ITEMS: 500,
} as const;
