import { z } from 'zod';
import {
  BUSINESS_TYPES,
  breadcrumbSchema,
  imageSchema,
  maskedContactSchema,
  planBadgeSchema,
  paginationQuery,
  queryBoolean,
  queryText,
  ratingSummarySchema,
} from './common';

/* ───────────── queries ───────────── */

export const PRODUCT_SORTS = ['relevance', 'newest', 'price_asc', 'price_desc', 'popular'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

/** GET /products and GET /search?type=products. */
export const productListQuerySchema = z
  .object({
    q: queryText(120),
    /** Category slug; includes its subcategories. */
    category: queryText(120),
    categoryId: queryText(40),
    city: queryText(80),
    state: queryText(80),
    priceMin: z.coerce.number().min(0).optional(),
    priceMax: z.coerce.number().min(0).optional(),
    businessType: z.enum(BUSINESS_TYPES).optional(),
    verified: queryBoolean.optional(),
    exporter: queryBoolean.optional(),
    sort: z.enum(PRODUCT_SORTS).default('relevance'),
    ...paginationQuery,
  })
  .refine((v) => v.priceMin === undefined || v.priceMax === undefined || v.priceMin <= v.priceMax, {
    error: 'priceMin must be less than or equal to priceMax',
    path: ['priceMin'],
  });
export type ProductListQuery = z.output<typeof productListQuerySchema>;

/* ───────────── responses ───────────── */

export const productCompanyBriefSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  city: z.string(),
  state: z.string(),
  isVerified: z.boolean(),
  isPremium: z.boolean(),
  plan: planBadgeSchema,
  isExporter: z.boolean(),
});

export const productCardSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  image: imageSchema.nullable(),
  /** INR. Both null means "Ask for price". */
  priceMin: z.number().nullable(),
  priceMax: z.number().nullable(),
  priceUnit: z.string().nullable(),
  moq: z.int().nullable(),
  moqUnit: z.string().nullable(),
  isService: z.boolean(),
  category: z.object({ name: z.string(), slug: z.string() }),
  company: productCompanyBriefSchema,
  rating: ratingSummarySchema,
});
export type ProductCard = z.output<typeof productCardSchema>;

export const ratingBreakdownSchema = ratingSummarySchema.extend({
  /** Count of reviews per star, index 0 = 1 star … index 4 = 5 stars. */
  breakdown: z.array(z.int()).length(5),
});
export type RatingBreakdown = z.output<typeof ratingBreakdownSchema>;

export const productSellerSchema = productCompanyBriefSchema.extend({
  logo: imageSchema.nullable(),
  businessType: z.enum(BUSINESS_TYPES),
  gstVerified: z.boolean(),
  yearEstablished: z.int().nullable(),
  /** Year the company joined Digimart 360. */
  memberSince: z.int(),
  responseRate: z.int().nullable(),
  contact: maskedContactSchema,
});

export const productDetailSchema = productCardSchema.extend({
  description: z.string().nullable(),
  brand: z.string().nullable(),
  images: z.array(imageSchema),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  breadcrumb: breadcrumbSchema,
  company: productSellerSchema,
  rating: ratingBreakdownSchema,
  views: z.int(),
  publishedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type ProductDetail = z.output<typeof productDetailSchema>;

export const similarProductsSchema = z.object({
  /** Same category, other sellers first. */
  similar: z.array(productCardSchema),
  /** Other products from the same seller. */
  fromSameSeller: z.array(productCardSchema),
});
export type SimilarProducts = z.output<typeof similarProductsSchema>;

export const productListSchema = z.array(productCardSchema);

/* ───────────── categories ───────────── */

export const categoryDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  seoIntro: z.string().nullable(),
  image: imageSchema.nullable(),
  icon: z.string().nullable(),
  specTemplate: z.array(z.string()),
  parent: z.object({ name: z.string(), slug: z.string() }).nullable(),
  breadcrumb: breadcrumbSchema,
  children: z.array(
    z.object({ id: z.string(), name: z.string(), slug: z.string(), productCount: z.int() }),
  ),
  /** Active products in this category and its subcategories. */
  productCount: z.int(),
});
export type CategoryDetail = z.output<typeof categoryDetailSchema>;
