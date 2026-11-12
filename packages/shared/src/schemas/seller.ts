import { z } from 'zod';
import { SELLER_RULES } from '../constants';
import { emailSchema } from './auth';
import { productCardSchema } from './catalog';
import {
  BUSINESS_TYPES,
  imageSchema,
  paginationQuery,
  queryText,
  ratingSummarySchema,
} from './common';
import { companyCardSchema } from './company';
import { enquirySummarySchema } from './leads';
import { indianMobileSchema, personNameSchema } from './user';

/* ───────────── field helpers ───────────── */

/**
 * Text that can be cleared on update: `undefined` = unchanged, `null` or `""` = clear.
 * Output is `string | null | undefined`.
 */
const clearableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value));

/** Like `clearableText`, but upper-cased and checked against a pattern when present. */
const clearableCode = (pattern: RegExp, error: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.toUpperCase().replace(/\s+/g, ''))
    .pipe(z.union([z.literal(''), z.string().regex(pattern, { error })]))
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value));

/** GSTIN: 2-digit state code, PAN, entity number, "Z", checksum character. */
export const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/;
/** Importer-Exporter Code: 10 characters (the PAN for most businesses). */
export const IEC_PATTERN = /^[A-Z0-9]{10}$/;
export const PINCODE_PATTERN = /^[1-9]\d{5}$/;

/** A Cloudinary image the caller uploaded through `POST /media/sign`. */
export const uploadedImageInputSchema = z.object({
  url: z
    .url({ protocol: /^https$/ })
    .refine((url) => url.startsWith('https://res.cloudinary.com/'), {
      error: 'Images must be uploaded through Digimart 360',
    }),
  publicId: z.string().trim().min(1).max(255),
});
export type UploadedImageInput = z.input<typeof uploadedImageInputSchema>;

/* ───────────── seller company (onboarding + profile) ───────────── */

const companyFields = {
  // Step 1: business details
  name: z.string().trim().min(2).max(120),
  businessType: z.enum(BUSINESS_TYPES),
  yearEstablished: z
    .int()
    .min(1800)
    .refine((year) => year <= new Date().getFullYear(), { error: 'Year cannot be in the future' })
    .nullable()
    .optional(),
  /** Free text range, e.g. "51-100". */
  employeeCount: clearableText(40),
  /** Free text range, e.g. "₹5–10 Cr". */
  annualTurnover: clearableText(40),
  gstNumber: clearableCode(GSTIN_PATTERN, 'Enter a valid 15-character GSTIN'),
  panNumber: clearableCode(PAN_PATTERN, 'Enter a valid 10-character PAN'),
  iecCode: clearableCode(IEC_PATTERN, 'Enter a valid 10-character IEC'),
  isExporter: z.boolean(),
  exportCountries: z.array(z.string().trim().min(2).max(60)).max(SELLER_RULES.MAX_EXPORT_COUNTRIES),
  // Step 2: contact and address
  contactPerson: personNameSchema.nullable().optional(),
  /** Business email shown (masked) on the profile. Defaults to the account email. */
  email: emailSchema.nullable().optional(),
  phone: indianMobileSchema.nullable().optional(),
  website: z
    .url({ protocol: /^https?$/, error: 'Enter a full URL, e.g. https://example.com' })
    .max(200)
    .nullable()
    .optional(),
  address: clearableText(300),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: z
    .string()
    .trim()
    .pipe(z.union([z.literal(''), z.string().regex(PINCODE_PATTERN, 'Enter a 6-digit pincode')]))
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value)),
  // Step 3: story (logo and banner are uploaded after the company exists; see update)
  about: clearableText(4000),
};

/** `POST /seller/company`: onboarding steps 1–3 in one request. */
export const createCompanySchema = z.object({
  ...companyFields,
  isExporter: companyFields.isExporter.default(false),
  exportCountries: companyFields.exportCountries.default([]),
});
export type CreateCompanyInput = z.input<typeof createCompanySchema>;

/**
 * `PATCH /seller/company`: any subset. `logo` / `banner` must be the company's own uploads
 * (purpose "company"); `null` removes them.
 */
export const updateCompanySchema = z
  .object({
    ...companyFields,
    logo: uploadedImageInputSchema.nullable(),
    banner: uploadedImageInputSchema.nullable(),
  })
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateCompanyInput = z.input<typeof updateCompanySchema>;

export const COMPANY_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

/** Fields that count towards the profile-completion meter, with their weight. */
export const PROFILE_COMPLETION_FIELDS = [
  { key: 'logo', label: 'Company logo', weight: 15 },
  { key: 'about', label: 'About your business', weight: 15 },
  { key: 'banner', label: 'Profile banner', weight: 10 },
  { key: 'yearEstablished', label: 'Year established', weight: 5 },
  { key: 'gstNumber', label: 'GST number', weight: 10 },
  { key: 'contactPerson', label: 'Contact person', weight: 5 },
  { key: 'phone', label: 'Business phone', weight: 10 },
  { key: 'email', label: 'Business email', weight: 5 },
  { key: 'address', label: 'Full address', weight: 5 },
  { key: 'pincode', label: 'Pincode', weight: 5 },
  { key: 'products', label: 'At least one live product', weight: 15 },
] as const;
export type ProfileCompletionKey = (typeof PROFILE_COMPLETION_FIELDS)[number]['key'];

export const profileCompletenessSchema = z.object({
  /** 0–100. */
  percent: z.int(),
  missing: z.array(z.object({ key: z.string(), label: z.string() })),
});
export type ProfileCompleteness = z.output<typeof profileCompletenessSchema>;

/** Weighted completeness of a seller profile (shared so web can preview it while editing). */
export function profileCompleteness(
  filled: Partial<Record<ProfileCompletionKey, unknown>>,
): ProfileCompleteness {
  let percent = 0;
  const missing: ProfileCompleteness['missing'] = [];
  for (const field of PROFILE_COMPLETION_FIELDS) {
    const value = filled[field.key];
    const present =
      value !== null &&
      value !== undefined &&
      value !== false &&
      value !== '' &&
      !(typeof value === 'number' && value === 0);
    if (present) percent += field.weight;
    else missing.push({ key: field.key, label: field.label });
  }
  return { percent: Math.min(100, percent), missing };
}

/** The seller's own company: every field, unmasked, including PAN and moderation status. */
export const sellerCompanySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  status: z.enum(COMPANY_STATUSES),
  /** Why an admin rejected or suspended the company. */
  statusReason: z.string().nullable(),
  isVerified: z.boolean(),
  gstVerified: z.boolean(),
  isPremium: z.boolean(),
  logo: imageSchema.nullable(),
  banner: imageSchema.nullable(),
  about: z.string().nullable(),
  businessType: z.enum(BUSINESS_TYPES),
  yearEstablished: z.int().nullable(),
  employeeCount: z.string().nullable(),
  annualTurnover: z.string().nullable(),
  gstNumber: z.string().nullable(),
  panNumber: z.string().nullable(),
  iecCode: z.string().nullable(),
  isExporter: z.boolean(),
  exportCountries: z.array(z.string()),
  contactPerson: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string(),
  state: z.string(),
  country: z.string(),
  pincode: z.string().nullable(),
  completeness: profileCompletenessSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type SellerCompany = z.output<typeof sellerCompanySchema>;

/**
 * Onboarding result. The access token already carries the SELLER role and company id, so the
 * client can use seller endpoints immediately (the refresh token is unchanged).
 */
export const onboardingResultSchema = z.object({
  company: sellerCompanySchema,
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
});
export type OnboardingResult = z.output<typeof onboardingResultSchema>;

/* ───────────── seller products ───────────── */

export const PRODUCT_STATUSES = ['DRAFT', 'PENDING', 'ACTIVE', 'REJECTED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const productImageInputSchema = uploadedImageInputSchema.extend({
  alt: clearableText(160),
});

export const productSpecInputSchema = z.object({
  label: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(200),
});

/** Rupees with at most 2 decimals. */
const price = z
  .number()
  .positive()
  .max(1e10)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    error: 'Use at most 2 decimal places',
  })
  .nullable()
  .optional();

const productFields = {
  name: z.string().trim().min(3).max(140),
  isService: z.boolean(),
  /** A subcategory id (from `GET /seller/categories`). */
  categoryId: z.string().trim().min(1).max(40),
  /** Plain text; line breaks are kept. Clients render it escaped. */
  description: clearableText(8000),
  priceMin: price,
  priceMax: price,
  priceUnit: clearableText(30),
  moq: z.int().positive().max(1_000_000_000).nullable().optional(),
  moqUnit: clearableText(30),
  brand: clearableText(80),
  /** Ordered; the first image is the cover. Replaces all images when sent. */
  images: z.array(productImageInputSchema).max(SELLER_RULES.MAX_PRODUCT_IMAGES),
  /** Ordered label/value rows. Replaces all specifications when sent. */
  specs: z.array(productSpecInputSchema).max(SELLER_RULES.MAX_PRODUCT_SPECS),
  /** true = publish (goes live), false = keep as draft. Omit on update to keep the status. */
  publish: z.boolean(),
};

type ProductShape = {
  priceMin?: number | null;
  priceMax?: number | null;
  images?: { publicId: string }[];
  specs?: { label: string }[];
};

function checkProduct(value: ProductShape, ctx: z.RefinementCtx) {
  if (value.priceMin != null && value.priceMax != null && value.priceMax < value.priceMin) {
    ctx.addIssue({
      code: 'custom',
      path: ['priceMax'],
      message: 'Maximum price must be at least the minimum price',
    });
  }
  if (value.images) {
    const ids = value.images.map((image) => image.publicId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: 'custom', path: ['images'], message: 'Each image can be added once' });
    }
  }
  if (value.specs) {
    const labels = value.specs.map((spec) => spec.label.toLowerCase());
    labels.forEach((label, index) => {
      if (labels.indexOf(label) !== index) {
        ctx.addIssue({
          code: 'custom',
          path: ['specs', index, 'label'],
          message: 'Each specification label can be used once',
        });
      }
    });
  }
}

/** `POST /seller/products`. */
export const createProductSchema = z
  .object({
    ...productFields,
    isService: productFields.isService.default(false),
    images: productFields.images.default([]),
    specs: productFields.specs.default([]),
    publish: productFields.publish.default(false),
  })
  .superRefine(checkProduct);
export type CreateProductInput = z.input<typeof createProductSchema>;

/** `PATCH /seller/products/:id`: any subset; `images` and `specs` replace the whole list. */
export const updateProductSchema = z
  .object(productFields)
  .partial()
  .superRefine(checkProduct)
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateProductInput = z.input<typeof updateProductSchema>;

export const SELLER_PRODUCT_SORTS = ['updated', 'newest', 'views', 'name'] as const;

export const sellerProductQuerySchema = z.object({
  q: queryText(120),
  status: z.enum(PRODUCT_STATUSES).optional(),
  categoryId: queryText(40),
  sort: z.enum(SELLER_PRODUCT_SORTS).default('updated'),
  ...paginationQuery,
});
export type SellerProductQuery = z.output<typeof sellerProductQuerySchema>;

const categoryRefSchema = z.object({ id: z.string(), name: z.string(), slug: z.string() });

/** Row in the seller's product table. */
export const sellerProductRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  image: imageSchema.nullable(),
  category: categoryRefSchema,
  /** INR. */
  priceMin: z.number().nullable(),
  priceMax: z.number().nullable(),
  priceUnit: z.string().nullable(),
  isService: z.boolean(),
  status: z.enum(PRODUCT_STATUSES),
  /** Why moderation rejected it (shown to the seller). */
  rejectionReason: z.string().nullable(),
  /** On the homepage "Featured products" (uses a plan slot). */
  isFeatured: z.boolean(),
  views: z.int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type SellerProductRow = z.output<typeof sellerProductRowSchema>;

/** Everything the edit form needs. */
export const sellerProductDetailSchema = sellerProductRowSchema.extend({
  description: z.string().nullable(),
  moq: z.int().nullable(),
  moqUnit: z.string().nullable(),
  brand: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  images: z.array(imageSchema.extend({ publicId: z.string().nullable() })),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  category: categoryRefSchema.extend({
    parent: categoryRefSchema.nullable(),
    /** Suggested specification labels for this category. */
    specTemplate: z.array(z.string()),
  }),
});
export type SellerProductDetail = z.output<typeof sellerProductDetailSchema>;

/** `GET /seller/categories`: flat list of selectable (leaf) categories for the picker. */
export const sellerCategoryOptionSchema = categoryRefSchema.extend({
  parent: categoryRefSchema.nullable(),
  specTemplate: z.array(z.string()),
});
export type SellerCategoryOption = z.output<typeof sellerCategoryOptionSchema>;

/* ───────────── seller overview ───────────── */

export const sellerOverviewSchema = z.object({
  company: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.enum(COMPANY_STATUSES),
    statusReason: z.string().nullable(),
    isVerified: z.boolean(),
    logo: imageSchema.nullable(),
  }),
  completeness: profileCompletenessSchema,
  stats: z.object({
    /** Total views across all products. */
    productViews: z.int(),
    products: z.object({
      total: z.int(),
      active: z.int(),
      draft: z.int(),
      pending: z.int(),
      rejected: z.int(),
    }),
    /** Calendar month in IST. */
    enquiriesThisMonth: z.int(),
    unreadEnquiries: z.int(),
    /** Open buy leads in the categories the company sells in. */
    openLeads: z.int(),
    quotesSentThisMonth: z.int(),
    quotesAccepted: z.int(),
  }),
  rating: ratingSummarySchema,
  latestEnquiries: z.array(enquirySummarySchema),
});
export type SellerOverview = z.output<typeof sellerOverviewSchema>;

/* ───────────── saved items ───────────── */

export const SAVED_TYPES = ['products', 'companies'] as const;
export type SavedType = (typeof SAVED_TYPES)[number];

export const savedListQuerySchema = z.object({
  type: z.enum(SAVED_TYPES).default('products'),
  ...paginationQuery,
});
export type SavedListQuery = z.output<typeof savedListQuerySchema>;

/** One saved product or supplier; exactly one of `product` / `company` is set. */
export const savedItemSchema = z.object({
  id: z.string(),
  savedAt: z.iso.datetime(),
  product: productCardSchema.nullable(),
  company: companyCardSchema.nullable(),
});
export type SavedItem = z.output<typeof savedItemSchema>;

/** Every saved id, so clients can render "saved" hearts without a request per card. */
export const savedIdsSchema = z.object({
  productIds: z.array(z.string()),
  companyIds: z.array(z.string()),
});
export type SavedIds = z.output<typeof savedIdsSchema>;

export const savedStateSchema = z.object({ saved: z.boolean() });
