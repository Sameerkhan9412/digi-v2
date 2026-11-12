import { z } from 'zod';
import {
  BUSINESS_TYPES,
  imageSchema,
  maskedContactSchema,
  planBadgeSchema,
  paginationQuery,
  queryBoolean,
  queryText,
  ratingSummarySchema,
} from './common';

export const COMPANY_SORTS = ['relevance', 'newest', 'name'] as const;
export type CompanySort = (typeof COMPANY_SORTS)[number];

/** GET /companies and GET /search?type=companies. */
export const companyListQuerySchema = z.object({
  q: queryText(120),
  category: queryText(120),
  city: queryText(80),
  state: queryText(80),
  businessType: z.enum(BUSINESS_TYPES).optional(),
  verified: queryBoolean.optional(),
  exporter: queryBoolean.optional(),
  exportCountry: queryText(60),
  sort: z.enum(COMPANY_SORTS).default('relevance'),
  ...paginationQuery,
});
export type CompanyListQuery = z.output<typeof companyListQuerySchema>;

export const companyCardSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  logo: imageSchema.nullable(),
  city: z.string(),
  state: z.string(),
  businessType: z.enum(BUSINESS_TYPES),
  yearEstablished: z.int().nullable(),
  isVerified: z.boolean(),
  gstVerified: z.boolean(),
  isExporter: z.boolean(),
  isPremium: z.boolean(),
  plan: planBadgeSchema,
  exportCountries: z.array(z.string()),
  productCount: z.int(),
  /** First ~160 characters of the about text. */
  summary: z.string().nullable(),
});
export type CompanyCard = z.output<typeof companyCardSchema>;

export const companyProfileSchema = companyCardSchema.extend({
  banner: imageSchema.nullable(),
  about: z.string().nullable(),
  employeeCount: z.string().nullable(),
  annualTurnover: z.string().nullable(),
  /** GSTIN and IEC are public business registrations; PAN is never exposed. */
  gstNumber: z.string().nullable(),
  iecCode: z.string().nullable(),
  website: z.string().nullable(),
  address: z.string().nullable(),
  pincode: z.string().nullable(),
  country: z.string(),
  memberSince: z.int(),
  responseRate: z.int().nullable(),
  rating: ratingSummarySchema,
  contact: maskedContactSchema,
  /** Categories the company sells in, with active product counts (for the Products tab filter). */
  categories: z.array(z.object({ name: z.string(), slug: z.string(), count: z.int() })),
});
export type CompanyProfile = z.output<typeof companyProfileSchema>;

export const companyListSchema = z.array(companyCardSchema);

/** GET /companies/:slug/products */
export const companyProductsQuerySchema = z.object({
  category: queryText(120),
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'popular']).default('newest'),
  excludeId: queryText(40),
  ...paginationQuery,
});
export type CompanyProductsQuery = z.output<typeof companyProductsQuerySchema>;
