import { z } from 'zod';
import { USER_ROLES } from '../constants';
import { BUSINESS_TYPES, imageSchema, paginationQuery, queryBoolean, queryText } from './common';
import { REQUIREMENT_STATUSES } from './leads';
import {
  COMPANY_STATUSES,
  PRODUCT_STATUSES,
  profileCompletenessSchema,
  uploadedImageInputSchema,
} from './seller';

/*
 * Admin API contract (`/api/v1/admin/*`, ADMIN role only, ADR-0012). Admin lists use numbered
 * pages (`?page=`) as the brief allows; every write is recorded in the audit log.
 */

/* ───────────── shared pieces ───────────── */

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Optional text that can be cleared: `undefined` = unchanged, `null` / `""` = clear. */
const clearable = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value));

/** Moderation reason shown to the seller or buyer. */
const reasonSchema = text(5, 500);

/** A link on the site: an internal path ("/category/textiles") or a full https URL. */
export const linkHrefSchema = z
  .string()
  .trim()
  .max(300)
  .refine((value) => /^\/(?!\/)[^\s]*$/.test(value) || /^https:\/\/[^\s]+$/.test(value), {
    error: 'Use a path starting with / or a full https:// link',
  });

/** Lower-case slug: letters, digits and single hyphens. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Use lower-case letters, digits and hyphens' });

const personRefSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string(),
});

const listQuery = <const T extends readonly [string, ...string[]]>(
  sorts: T,
  defaultSort: T[number],
) => ({
  q: queryText(120),
  sort: z.enum(sorts).default(defaultSort),
  ...paginationQuery,
});

/** Reorder siblings: ids in their new order (sortOrder becomes 10, 20, 30…). */
export const reorderSchema = z.object({
  ids: z
    .array(z.string().min(1).max(40))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, { error: 'Each id can appear once' }),
});
export type ReorderInput = z.input<typeof reorderSchema>;

/* ───────────── dashboard and audit log ───────────── */

export const auditEntrySchema = z.object({
  id: z.string(),
  /** Stable action name, e.g. "company.approve". */
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  summary: z.string(),
  reason: z.string().nullable(),
  actor: personRefSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditEntry = z.output<typeof auditEntrySchema>;

export const AUDIT_ENTITY_TYPES = [
  'company',
  'product',
  'category',
  'requirement',
  'review',
  'user',
  'banner',
  'brand',
  'testimonial',
  'stat',
  'page',
  'faq',
  'plan',
  'credit-pack',
  'payment',
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

export const auditQuerySchema = z.object({
  entityType: z.enum(AUDIT_ENTITY_TYPES).optional(),
  entityId: queryText(40),
  ...paginationQuery,
});

export const adminDashboardSchema = z.object({
  users: z.object({ total: z.int(), newThisWeek: z.int(), blocked: z.int() }),
  sellers: z.object({
    total: z.int(),
    approved: z.int(),
    pending: z.int(),
    verified: z.int(),
  }),
  products: z.object({ total: z.int(), active: z.int(), pending: z.int(), rejected: z.int() }),
  enquiries: z.object({ total: z.int(), last30Days: z.int() }),
  requirements: z.object({ total: z.int(), open: z.int(), pending: z.int() }),
  quotations: z.object({ total: z.int(), last30Days: z.int() }),
  reviews: z.object({ total: z.int(), hidden: z.int() }),
  revenue: z.object({
    /** Paid in the last 30 days, GST-inclusive, net of refunds. */
    last30DaysPaise: z.int(),
    paidLast30Days: z.int(),
    activeSubscriptions: z.int(),
  }),
  recentActivity: z.array(auditEntrySchema),
});
export type AdminDashboard = z.output<typeof adminDashboardSchema>;

/* ───────────── sellers (companies) ───────────── */

export const ADMIN_COMPANY_SORTS = ['newest', 'oldest', 'name'] as const;

export const adminCompanyQuerySchema = z.object({
  ...listQuery(ADMIN_COMPANY_SORTS, 'newest'),
  status: z.enum(COMPANY_STATUSES).optional(),
  verified: queryBoolean.optional(),
});
export type AdminCompanyQuery = z.output<typeof adminCompanyQuerySchema>;

export const adminCompanyRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  logo: imageSchema.nullable(),
  businessType: z.enum(BUSINESS_TYPES),
  city: z.string(),
  state: z.string(),
  status: z.enum(COMPANY_STATUSES),
  statusReason: z.string().nullable(),
  isVerified: z.boolean(),
  gstVerified: z.boolean(),
  isPremium: z.boolean(),
  gstNumber: z.string().nullable(),
  owner: personRefSchema.extend({ isBlocked: z.boolean() }),
  productCount: z.int(),
  createdAt: z.iso.datetime(),
});
export type AdminCompanyRow = z.output<typeof adminCompanyRowSchema>;

export const adminCompanyDetailSchema = adminCompanyRowSchema.extend({
  banner: imageSchema.nullable(),
  about: z.string().nullable(),
  yearEstablished: z.int().nullable(),
  employeeCount: z.string().nullable(),
  annualTurnover: z.string().nullable(),
  panNumber: z.string().nullable(),
  iecCode: z.string().nullable(),
  isExporter: z.boolean(),
  exportCountries: z.array(z.string()),
  contactPerson: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  address: z.string().nullable(),
  pincode: z.string().nullable(),
  country: z.string(),
  reviewedAt: z.iso.datetime().nullable(),
  verifiedAt: z.iso.datetime().nullable(),
  completeness: profileCompletenessSchema,
  productsByStatus: z.object({
    DRAFT: z.int(),
    PENDING: z.int(),
    ACTIVE: z.int(),
    REJECTED: z.int(),
  }),
  enquiryCount: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminCompanyDetail = z.output<typeof adminCompanyDetailSchema>;

export const COMPANY_MODERATION_ACTIONS = ['approve', 'reject', 'suspend'] as const;

/** `POST /admin/companies/:id/moderate`. Approving a suspended company reinstates it. */
export const moderateCompanySchema = z
  .object({
    action: z.enum(COMPANY_MODERATION_ACTIONS),
    reason: reasonSchema.optional(),
  })
  .refine((value) => value.action === 'approve' || value.reason, {
    path: ['reason'],
    error: 'Tell the seller why',
  });
export type ModerateCompanyInput = z.input<typeof moderateCompanySchema>;

/** `PATCH /admin/companies/:id`: badges. GST-verified needs a GSTIN on the profile. */
export const updateAdminCompanySchema = z
  .object({
    isVerified: z.boolean(),
    gstVerified: z.boolean(),
    isPremium: z.boolean(),
  })
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateAdminCompanyInput = z.input<typeof updateAdminCompanySchema>;

/* ───────────── products ───────────── */

export const ADMIN_PRODUCT_SORTS = ['updated', 'oldest', 'newest', 'views'] as const;

export const adminProductQuerySchema = z.object({
  ...listQuery(ADMIN_PRODUCT_SORTS, 'updated'),
  status: z.enum(PRODUCT_STATUSES).optional(),
  companyId: queryText(40),
  categoryId: queryText(40),
  featured: queryBoolean.optional(),
});
export type AdminProductQuery = z.output<typeof adminProductQuerySchema>;

const refSchema = z.object({ id: z.string(), name: z.string(), slug: z.string() });

export const adminProductRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  image: imageSchema.nullable(),
  category: refSchema,
  company: refSchema.extend({ status: z.enum(COMPANY_STATUSES) }),
  status: z.enum(PRODUCT_STATUSES),
  rejectionReason: z.string().nullable(),
  isFeatured: z.boolean(),
  isService: z.boolean(),
  priceMin: z.number().nullable(),
  priceMax: z.number().nullable(),
  priceUnit: z.string().nullable(),
  views: z.int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AdminProductRow = z.output<typeof adminProductRowSchema>;

export const adminProductDetailSchema = adminProductRowSchema.extend({
  description: z.string().nullable(),
  moq: z.int().nullable(),
  moqUnit: z.string().nullable(),
  brand: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  images: z.array(imageSchema),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
});
export type AdminProductDetail = z.output<typeof adminProductDetailSchema>;

export const PRODUCT_MODERATION_ACTIONS = ['approve', 'reject'] as const;

/** `POST /admin/products/:id/moderate`. */
export const moderateProductSchema = z
  .object({
    action: z.enum(PRODUCT_MODERATION_ACTIONS),
    reason: reasonSchema.optional(),
  })
  .refine((value) => value.action === 'approve' || value.reason, {
    path: ['reason'],
    error: 'Tell the seller what to fix',
  });
export type ModerateProductInput = z.input<typeof moderateProductSchema>;

/** `PATCH /admin/products/:id`: homepage "Featured products" (live products only). */
export const updateAdminProductSchema = z.object({ isFeatured: z.boolean() });
export type UpdateAdminProductInput = z.input<typeof updateAdminProductSchema>;

/* ───────────── categories ───────────── */

export const adminCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  parentId: z.string().nullable(),
  description: z.string().nullable(),
  seoIntro: z.string().nullable(),
  image: imageSchema.nullable(),
  icon: z.string().nullable(),
  isTrending: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  specTemplate: z.array(z.string()),
  productCount: z.int(),
  childCount: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminCategory = z.output<typeof adminCategorySchema>;

const specTemplateSchema = z
  .array(text(1, 60))
  .max(30)
  .refine((labels) => new Set(labels.map((l) => l.toLowerCase())).size === labels.length, {
    error: 'Each label can appear once',
  });

const categoryFields = {
  name: text(2, 80),
  /** Generated from the name when omitted. Changing it changes the public URL. */
  slug: slugSchema,
  /** A top-level category id, or null for a top-level category (the tree has two levels). */
  parentId: z.string().min(1).max(40).nullable(),
  description: clearable(500),
  seoIntro: clearable(2000),
  image: uploadedImageInputSchema.nullable(),
  /** lucide-react icon name in kebab case, e.g. "factory". */
  icon: z
    .string()
    .trim()
    .max(40)
    .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, { error: 'Use a lucide icon name, e.g. "factory"' })
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value)),
  isTrending: z.boolean(),
  isActive: z.boolean(),
  specTemplate: specTemplateSchema,
};

export const createCategorySchema = z.object({
  ...categoryFields,
  slug: categoryFields.slug.optional(),
  parentId: categoryFields.parentId.default(null),
  image: categoryFields.image.optional(),
  isTrending: categoryFields.isTrending.default(false),
  isActive: categoryFields.isActive.default(true),
  specTemplate: categoryFields.specTemplate.default([]),
});
export type CreateCategoryInput = z.input<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object(categoryFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateCategoryInput = z.input<typeof updateCategorySchema>;

/** `POST /admin/categories/reorder`: siblings under one parent (null = top level). */
export const reorderCategoriesSchema = reorderSchema.extend({
  parentId: z.string().min(1).max(40).nullable(),
});
export type ReorderCategoriesInput = z.input<typeof reorderCategoriesSchema>;

/* ───────────── homepage CMS ───────────── */

const sortOrderSchema = z.int().min(0).max(100_000);

export const adminBannerSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().nullable(),
  image: imageSchema,
  mobileImage: imageSchema.nullable(),
  ctaLabel: z.string().nullable(),
  ctaHref: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminBanner = z.output<typeof adminBannerSchema>;

const bannerFields = {
  title: text(3, 120),
  subtitle: clearable(240),
  image: uploadedImageInputSchema,
  mobileImage: uploadedImageInputSchema.nullable(),
  ctaLabel: clearable(40),
  ctaHref: linkHrefSchema.nullable(),
  isActive: z.boolean(),
  sortOrder: sortOrderSchema,
};

/** A button label needs a link (on update, `null` clears the link). */
function ctaPair(
  value: { ctaLabel?: string | null; ctaHref?: string | null },
  ctx: z.RefinementCtx,
  creating: boolean,
) {
  const missing = creating ? !value.ctaHref : value.ctaHref === null;
  if (value.ctaLabel && missing) {
    ctx.addIssue({ code: 'custom', path: ['ctaHref'], message: 'Add a link for the button' });
  }
}

export const createBannerSchema = z
  .object({
    ...bannerFields,
    mobileImage: bannerFields.mobileImage.optional(),
    ctaHref: bannerFields.ctaHref.optional(),
    isActive: bannerFields.isActive.default(true),
    sortOrder: bannerFields.sortOrder.optional(),
  })
  .superRefine((value, ctx) => ctaPair(value, ctx, true));
export type CreateBannerInput = z.input<typeof createBannerSchema>;

export const updateBannerSchema = z
  .object(bannerFields)
  .partial()
  .superRefine((value, ctx) => ctaPair(value, ctx, false))
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateBannerInput = z.input<typeof updateBannerSchema>;

export const adminBrandSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Raw logo URL (seeded placeholders may not be Cloudinary images). */
  logo: z.string(),
  href: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminBrand = z.output<typeof adminBrandSchema>;

const brandFields = {
  name: text(2, 80),
  logo: uploadedImageInputSchema,
  href: linkHrefSchema.nullable(),
  isActive: z.boolean(),
  sortOrder: sortOrderSchema,
};

export const createBrandSchema = z.object({
  ...brandFields,
  href: brandFields.href.optional(),
  isActive: brandFields.isActive.default(true),
  sortOrder: brandFields.sortOrder.optional(),
});
export type CreateBrandInput = z.input<typeof createBrandSchema>;

export const updateBrandSchema = z
  .object(brandFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateBrandInput = z.input<typeof updateBrandSchema>;

export const TESTIMONIAL_ROLES = ['BUYER', 'SELLER'] as const;

export const adminTestimonialSchema = z.object({
  id: z.string(),
  name: z.string(),
  company: z.string().nullable(),
  role: z.enum(TESTIMONIAL_ROLES),
  quote: z.string(),
  avatar: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminTestimonial = z.output<typeof adminTestimonialSchema>;

const testimonialFields = {
  name: text(2, 80),
  company: clearable(120),
  role: z.enum(TESTIMONIAL_ROLES),
  quote: text(10, 600),
  avatar: uploadedImageInputSchema.nullable(),
  isActive: z.boolean(),
  sortOrder: sortOrderSchema,
};

export const createTestimonialSchema = z.object({
  ...testimonialFields,
  avatar: testimonialFields.avatar.optional(),
  isActive: testimonialFields.isActive.default(true),
  sortOrder: testimonialFields.sortOrder.optional(),
});
export type CreateTestimonialInput = z.input<typeof createTestimonialSchema>;

export const updateTestimonialSchema = z
  .object(testimonialFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateTestimonialInput = z.input<typeof updateTestimonialSchema>;

export const adminStatSchema = z.object({
  id: z.string(),
  key: z.string(),
  label: z.string(),
  value: z.string(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminStat = z.output<typeof adminStatSchema>;

const statFields = {
  /** Stable identifier, e.g. "products". */
  key: slugSchema.max(40),
  /** "Products". */
  label: text(2, 40),
  /** "10L+". */
  value: text(1, 20),
  isActive: z.boolean(),
  sortOrder: sortOrderSchema,
};

export const createStatSchema = z.object({
  ...statFields,
  isActive: statFields.isActive.default(true),
  sortOrder: statFields.sortOrder.optional(),
});
export type CreateStatInput = z.input<typeof createStatSchema>;

export const updateStatSchema = z
  .object(statFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateStatInput = z.input<typeof updateStatSchema>;

/* ───────────── static pages and FAQs ───────────── */

export const adminPageRowSchema = z.object({
  slug: z.string(),
  title: z.string(),
  isPublished: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type AdminPageRow = z.output<typeof adminPageRowSchema>;

export const adminPageSchema = adminPageRowSchema.extend({
  body: z.string(),
  metaDescription: z.string().nullable(),
});
export type AdminPage = z.output<typeof adminPageSchema>;

/** `PATCH /admin/pages/:slug`. Body is the Markdown subset the site renders (escaped). */
export const updatePageSchema = z
  .object({
    title: text(2, 120),
    body: text(20, 50_000),
    metaDescription: clearable(200),
    isPublished: z.boolean(),
  })
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdatePageInput = z.input<typeof updatePageSchema>;

export const FAQ_AUDIENCES = ['BUYER', 'SELLER', 'GENERAL'] as const;
export type FaqAudience = (typeof FAQ_AUDIENCES)[number];

/** Public `GET /faqs` item. */
export const faqSchema = z.object({
  id: z.string(),
  audience: z.enum(FAQ_AUDIENCES),
  question: z.string(),
  /** Markdown subset, rendered escaped. */
  answer: z.string(),
});
export type Faq = z.output<typeof faqSchema>;

export const adminFaqSchema = faqSchema.extend({
  isActive: z.boolean(),
  sortOrder: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminFaq = z.output<typeof adminFaqSchema>;

const faqFields = {
  audience: z.enum(FAQ_AUDIENCES),
  question: text(5, 200),
  answer: text(5, 4000),
  isActive: z.boolean(),
  sortOrder: sortOrderSchema,
};

export const createFaqSchema = z.object({
  ...faqFields,
  audience: faqFields.audience.default('GENERAL'),
  isActive: faqFields.isActive.default(true),
  sortOrder: faqFields.sortOrder.optional(),
});
export type CreateFaqInput = z.input<typeof createFaqSchema>;

export const updateFaqSchema = z
  .object(faqFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateFaqInput = z.input<typeof updateFaqSchema>;

/* ───────────── buy leads (requirements) ───────────── */

export const ADMIN_REQUIREMENT_SORTS = ['newest', 'oldest'] as const;

export const adminRequirementQuerySchema = z.object({
  ...listQuery(ADMIN_REQUIREMENT_SORTS, 'newest'),
  status: z.enum(REQUIREMENT_STATUSES).optional(),
});
export type AdminRequirementQuery = z.output<typeof adminRequirementQuerySchema>;

export const adminRequirementSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.enum(REQUIREMENT_STATUSES),
  category: z.object({ name: z.string(), slug: z.string() }).nullable(),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  budget: z.number().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  timeline: z.string().nullable(),
  contactName: z.string(),
  contactEmail: z.string(),
  contactPhone: z.string().nullable(),
  /** Null for guest requirements. */
  buyer: personRefSchema.nullable(),
  attachmentCount: z.int(),
  quotationCount: z.int(),
  unlockCount: z.int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AdminRequirement = z.output<typeof adminRequirementSchema>;

export const REQUIREMENT_MODERATION_ACTIONS = ['approve', 'close', 'spam', 'reopen'] as const;
export type RequirementModerationAction = (typeof REQUIREMENT_MODERATION_ACTIONS)[number];

/** `POST /admin/requirements/:id/moderate`. */
export const moderateRequirementSchema = z.object({
  action: z.enum(REQUIREMENT_MODERATION_ACTIONS),
  /** Internal note for the audit log (not sent to the buyer). */
  reason: text(0, 500).optional(),
});
export type ModerateRequirementInput = z.input<typeof moderateRequirementSchema>;

/* ───────────── reviews ───────────── */

export const adminReviewQuerySchema = z.object({
  ...listQuery(['newest', 'oldest', 'lowest'] as const, 'newest'),
  hidden: queryBoolean.optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type AdminReviewQuery = z.output<typeof adminReviewQuerySchema>;

export const adminReviewSchema = z.object({
  id: z.string(),
  rating: z.int(),
  title: z.string().nullable(),
  comment: z.string().nullable(),
  isHidden: z.boolean(),
  product: refSchema,
  company: z.object({ name: z.string(), slug: z.string() }),
  author: personRefSchema,
  createdAt: z.iso.datetime(),
});
export type AdminReview = z.output<typeof adminReviewSchema>;

export const updateAdminReviewSchema = z.object({
  isHidden: z.boolean(),
  /** Internal note for the audit log. */
  reason: text(0, 500).optional(),
});
export type UpdateAdminReviewInput = z.input<typeof updateAdminReviewSchema>;

/* ───────────── users ───────────── */

export const adminUserQuerySchema = z.object({
  ...listQuery(['newest', 'oldest', 'last_login'] as const, 'newest'),
  role: z.enum(USER_ROLES).optional(),
  blocked: queryBoolean.optional(),
});
export type AdminUserQuery = z.output<typeof adminUserQuerySchema>;

export const adminUserSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string(),
  phone: z.string().nullable(),
  role: z.enum(USER_ROLES),
  isBlocked: z.boolean(),
  blockedReason: z.string().nullable(),
  emailVerified: z.boolean(),
  lastLoginAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  company: z
    .object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      status: z.enum(COMPANY_STATUSES),
    })
    .nullable(),
});
export type AdminUser = z.output<typeof adminUserSchema>;

/**
 * `PATCH /admin/users/:id`: change role. SELLER needs a company; a company owner cannot become
 * a BUYER (suspend the company instead). Admins cannot change their own role.
 */
export const updateAdminUserSchema = z.object({ role: z.enum(USER_ROLES) });
export type UpdateAdminUserInput = z.input<typeof updateAdminUserSchema>;

/** `POST /admin/users/:id/block`. Signs the user out everywhere at once. */
export const blockUserSchema = z.object({
  reason: reasonSchema,
  /** Also suspend the user's company so its listings leave the marketplace. */
  suspendCompany: z.boolean().default(false),
});
export type BlockUserInput = z.input<typeof blockUserSchema>;
