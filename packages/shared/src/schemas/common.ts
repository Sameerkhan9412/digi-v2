import { z } from 'zod';
import { PAGINATION } from '../constants';

/** Query-string boolean: only the literal strings "true" / "false". */
export const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

/** Trimmed optional query text; empty strings become undefined. */
export const queryText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/**
 * Pagination for every list endpoint (ADR-0008): an opaque `cursor` for infinite scroll
 * (Android) or a 1-based `page` for numbered, crawlable pages (web). `limit` max 50.
 */
export const paginationQuery = {
  cursor: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(PAGINATION.MAX_LIMIT).default(PAGINATION.DEFAULT_LIMIT),
};

export const pageMetaSchema = z.object({
  limit: z.int(),
  /** Pass back as `?cursor=` for the next page; null on the last page. */
  nextCursor: z.string().nullable(),
  /** Total matches (capped lists may report the cap). */
  total: z.int(),
  page: z.int(),
  pageCount: z.int(),
});
export type PageMeta = z.output<typeof pageMetaSchema>;

/** Cloudinary-transformed sizes so clients never resize (thumb 200, card 480, full 1600). */
export const imageSchema = z.object({
  url: z.string(),
  thumb: z.string(),
  card: z.string(),
  full: z.string(),
  alt: z.string().nullable(),
});
export type ImageVariants = z.output<typeof imageSchema>;

export const ratingSummarySchema = z.object({
  /** Average rounded to one decimal; 0 when there are no reviews. */
  average: z.number(),
  count: z.int(),
});
export type RatingSummary = z.output<typeof ratingSummarySchema>;

export const breadcrumbSchema = z.array(z.object({ name: z.string(), slug: z.string() }));

/** Contact details shown to everyone: masked until the buyer contacts the supplier (Phase 1c). */
export const maskedContactSchema = z.object({
  person: z.string().nullable(),
  phoneMasked: z.string().nullable(),
  emailMasked: z.string().nullable(),
});

/** Paid-plan badge on cards (Silver, Gold, Platinum); null on the free plan (ADR-0015). */
export const planBadgeSchema = z
  .object({ tier: z.int().min(1).max(3), name: z.string() })
  .nullable();

export const BUSINESS_TYPES = [
  'MANUFACTURER',
  'EXPORTER',
  'WHOLESALER',
  'DISTRIBUTOR',
  'RETAILER',
  'SERVICE_PROVIDER',
  'TRADER',
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  MANUFACTURER: 'Manufacturer',
  EXPORTER: 'Exporter',
  WHOLESALER: 'Wholesaler',
  DISTRIBUTOR: 'Distributor',
  RETAILER: 'Retailer',
  SERVICE_PROVIDER: 'Service Provider',
  TRADER: 'Trader',
};
