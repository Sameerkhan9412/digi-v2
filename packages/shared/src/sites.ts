import { z } from 'zod';
import { domainStatusSchema } from './domains';
import { emailSchema } from './schemas/auth';
import { imageSchema } from './schemas/common';
import { honeypotField, optionalText, text } from './schemas/leads';
import { indianMobileSchema, personNameSchema } from './schemas/user';

/*
 * White-label seller sites (ADR-0017): templates, theme settings, host handling and colours.
 * Shared by the API (validation, resolution) and the web app (rendering).
 */

export const SITE_TEMPLATES = {
  'classic-industrial': {
    label: 'Classic Industrial',
    description: 'Bold, structured and dependable: for manufacturers and engineering firms.',
    versions: ['v1'],
  },
  'modern-minimal': {
    label: 'Modern Minimal',
    description: 'Quiet, airy and product-first: for brands and consumer goods.',
    versions: ['v1'],
  },
  'export-pro': {
    label: 'Export Pro',
    description: 'Global-trade focused: export markets, credentials and bulk enquiries up front.',
    versions: ['v1'],
  },
} as const;
export type SiteTemplateId = keyof typeof SITE_TEMPLATES;
export const SITE_TEMPLATE_IDS = Object.keys(SITE_TEMPLATES) as SiteTemplateId[];
export const DEFAULT_SITE_TEMPLATE: SiteTemplateId = 'classic-industrial';

export const SITE_RULES = {
  /** Lowest plan tier whose sites are live (1 = Silver). Below it a placeholder is shown. */
  MIN_TIER: 1,
  /** "Powered by Digimart 360" is shown below this tier (3 = Platinum). */
  NO_BRANDING_TIER: 3,
  /** Host resolution is cached for this long in Redis. */
  RESOLVE_TTL_SECONDS: 300,
  /** Unknown hosts are remembered for a shorter time, so a new site appears quickly. */
  MISS_TTL_SECONDS: 60,
} as const;

/** Home page sections, in their default order. */
export const SITE_SECTIONS = [
  'hero',
  'about',
  'featured',
  'categories',
  'certificates',
  'contact',
] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];

/* ───────────── colours ───────────── */

const HEX = /^#[0-9a-f]{6}$/i;
const SURFACE = '#e8eef1';

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Darkens a colour step by step until it reaches `ratio` against `against`. */
export function ensureContrast(hex: string, against: string, ratio = 4.5): string {
  let [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  let out = hex.toLowerCase();
  for (let i = 0; i < 40 && contrast(out, against) < ratio; i += 1) {
    [r, g, b] = [r, g, b].map((v) => Math.floor(v * 0.92)) as [number, number, number];
    out = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  return out;
}

/**
 * CSS variables for a site's colours. The chosen colours are used for fills and accents; the
 * "strong" variants used for text, links and white-text buttons are darkened until they meet
 * WCAG AA (4.5:1) on the surface, so no seller choice can make a site unreadable.
 */
export function siteColorVars(colors: { primary: string; accent: string }): Record<string, string> {
  return {
    '--color-brand': colors.primary,
    '--color-brand-strong': ensureContrast(colors.primary, SURFACE),
    '--color-accent': colors.accent,
    '--color-accent-strong': ensureContrast(colors.accent, SURFACE),
  };
}

/* ───────────── theme config ───────────── */

const hexColor = z.string().regex(HEX, 'Use a #RRGGBB colour');
const shortText = (max: number) => z.string().trim().max(max);
const httpsUrl = z.url({ protocol: /^https$/ }).max(500);
/** Theme images are Cloudinary uploads (signed by the API), like every other image. */
const imageUrl = httpsUrl.refine((url) => url.startsWith('https://res.cloudinary.com/'), {
  error: 'Upload the image to Digimart 360 first',
});

export const siteBannerSchema = z.object({
  image: imageUrl,
  headline: shortText(90).min(1),
  subtitle: shortText(200).optional(),
  ctaLabel: shortText(30).optional(),
  ctaHref: shortText(300).optional(),
});

/**
 * `Company.themeConfig`. Every field has a default, so an empty object is a valid theme and
 * old configs keep working as fields are added.
 */
export const themeConfigSchema = z.object({
  template: z
    .enum(SITE_TEMPLATE_IDS as [SiteTemplateId, ...SiteTemplateId[]])
    .default(DEFAULT_SITE_TEMPLATE),
  version: z
    .string()
    .regex(/^v\d+$/)
    .default('v1'),
  colors: z
    .object({ primary: hexColor.default('#009a5e'), accent: hexColor.default('#eb6a0a') })
    .default({ primary: '#009a5e', accent: '#eb6a0a' }),
  /** Hero slides. Empty = the company banner with its name and tagline. */
  heroBanners: z.array(siteBannerSchema).max(6).default([]),
  tagline: shortText(160).optional(),
  /** Home sections in order; a section left out is hidden. */
  sections: z
    .array(z.enum(SITE_SECTIONS))
    .max(SITE_SECTIONS.length)
    .default([...SITE_SECTIONS]),
  /** Show the Gallery page (product images, banner and extra photos). */
  gallery: z.boolean().default(true),
  galleryImages: z
    .array(z.object({ image: imageUrl, caption: shortText(120).optional() }))
    .max(40)
    .default([]),
  /** Uploaded certificates (ISO, FSSAI, ...), shown with the verified credentials. */
  certificates: z
    .array(
      z.object({
        name: shortText(80).min(1),
        issuer: shortText(80).optional(),
        image: imageUrl.optional(),
      }),
    )
    .max(20)
    .default([]),
  contact: z
    .object({
      showPhone: z.boolean().default(true),
      showEmail: z.boolean().default(true),
      showAddress: z.boolean().default(true),
    })
    .default({ showPhone: true, showEmail: true, showAddress: true }),
  social: z
    .object({
      facebook: httpsUrl.optional(),
      instagram: httpsUrl.optional(),
      linkedin: httpsUrl.optional(),
      youtube: httpsUrl.optional(),
      x: httpsUrl.optional(),
    })
    .default({}),
  seo: z
    .object({ title: shortText(70).optional(), description: shortText(170).optional() })
    .default({}),
  /** Google Analytics 4 measurement id. */
  gaId: z
    .string()
    .regex(/^G-[A-Z0-9]{4,12}$/)
    .optional(),
});
export type ThemeConfig = z.output<typeof themeConfigSchema>;

/** Parses a stored config; anything invalid falls back to defaults instead of breaking a site. */
export function parseThemeConfig(
  raw: unknown,
  overrides: { template?: string | null; version?: string | null } = {},
): ThemeConfig {
  const base = typeof raw === 'object' && raw !== null ? raw : {};
  const merged = {
    ...base,
    ...(overrides.template ? { template: overrides.template } : {}),
    ...(overrides.version ? { version: overrides.version } : {}),
  };
  const parsed = themeConfigSchema.safeParse(merged);
  if (parsed.success) {
    const versions: readonly string[] = SITE_TEMPLATES[parsed.data.template].versions;
    return versions.includes(parsed.data.version) ? parsed.data : { ...parsed.data, version: 'v1' };
  }
  return themeConfigSchema.parse({});
}

/* ───────────── hosts ───────────── */

/** Lower-case host without port or trailing dot; null when it is not a plausible host name. */
export function normalizeHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const host = raw.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (
    host.length > 253 ||
    !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)
  )
    return null;
  return host;
}

/** Sub-domain labels sellers may not take. */
export const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'sites',
  'staging',
  'mail',
  'static',
  'cdn',
  'help',
  'blog',
  'status',
]);

/**
 * The seller subdomain in `host`, e.g. "acme" for "acme.digimart360.com", or null when the
 * host is not a single label directly under the sites root domain.
 */
export function subdomainOf(host: string, rootDomain: string): string | null {
  const suffix = `.${rootDomain.toLowerCase()}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label) && !RESERVED_SUBDOMAINS.has(label)
    ? label
    : null;
}

/* ───────────── API contracts ───────────── */

export const SITE_STATES = ['LIVE', 'UNPUBLISHED', 'PLAN_EXPIRED', 'SUSPENDED'] as const;
export type SiteState = (typeof SITE_STATES)[number];

export const siteHostQuerySchema = z.object({ host: z.string().trim().min(1).max(260) });

/** `GET /sites/resolve?host=`: which company a host belongs to and whether its site is live. */
export const siteResolutionSchema = z.object({
  /** The host the site should be served on (custom domain once verified, else the subdomain). */
  canonicalHost: z.string(),
  state: z.enum(SITE_STATES),
  company: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
  template: z.enum(SITE_TEMPLATE_IDS as [SiteTemplateId, ...SiteTemplateId[]]),
  version: z.string(),
  /** Show "Powered by Digimart 360" (plans below Platinum). */
  poweredBy: z.boolean(),
});
export type SiteResolution = z.output<typeof siteResolutionSchema>;

const siteProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  image: imageSchema.nullable(),
  priceMin: z.number().nullable(),
  priceMax: z.number().nullable(),
  priceUnit: z.string().nullable(),
  moq: z.number().nullable(),
  moqUnit: z.string().nullable(),
  isService: z.boolean(),
  category: z.object({ name: z.string(), slug: z.string() }),
});
export type SiteProduct = z.output<typeof siteProductSchema>;

/** `GET /sites/content?host=`: everything a template needs, from the company's own data. */
export const siteContentSchema = siteResolutionSchema.extend({
  theme: themeConfigSchema,
  /** Hero slides with image sizes (theme banners, else the company banner). */
  hero: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      subtitle: z.string().nullable(),
      image: imageSchema,
      mobileImage: imageSchema.nullable(),
      ctaLabel: z.string().nullable(),
      ctaHref: z.string().nullable(),
    }),
  ),
  profile: z.object({
    name: z.string(),
    logo: imageSchema.nullable(),
    banner: imageSchema.nullable(),
    about: z.string().nullable(),
    businessType: z.string(),
    yearEstablished: z.int().nullable(),
    employeeCount: z.string().nullable(),
    annualTurnover: z.string().nullable(),
    gstNumber: z.string().nullable(),
    gstVerified: z.boolean(),
    iecCode: z.string().nullable(),
    isVerified: z.boolean(),
    isExporter: z.boolean(),
    exportCountries: z.array(z.string()),
    city: z.string(),
    state: z.string(),
    country: z.string(),
    memberSince: z.int(),
    responseRate: z.int().nullable(),
    rating: z.object({ average: z.number().nullable(), count: z.int() }),
  }),
  /** Shown per the theme's contact switches; never masked on the seller's own site. */
  contact: z.object({
    person: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    address: z.string().nullable(),
    website: z.string().nullable(),
  }),
  categories: z.array(z.object({ name: z.string(), slug: z.string(), count: z.int() })),
  featured: z.array(siteProductSchema),
  productCount: z.int(),
  /** Gallery photos: extra photos first, then product images. Empty when the gallery is off. */
  gallery: z.array(z.object({ image: imageSchema, caption: z.string().nullable() })),
  /** Every live product slug, for the sitemap. */
  productSlugs: z.array(z.object({ slug: z.string(), updatedAt: z.iso.datetime() })),
  updatedAt: z.iso.datetime(),
});
export type SiteContent = z.output<typeof siteContentSchema>;

/** `POST /sites/enquiries`: the contact or product form on a seller's site (same rules as marketplace enquiries). */
export const siteEnquirySchema = z.object({
  host: z.string().trim().min(1).max(260),
  productId: z.string().min(1).max(40).optional(),
  quantity: optionalText(40),
  unit: optionalText(30),
  message: text(10, 2000),
  name: personNameSchema,
  email: emailSchema,
  phone: indianMobileSchema.optional(),
  city: optionalText(80),
  ...honeypotField,
});
export type SiteEnquiryInput = z.input<typeof siteEnquirySchema>;

/* ───────────── Seller site editor (ADR-0018) ───────────── */

export const SITE_STATUSES = ['DRAFT', 'PUBLISHED', 'UNPUBLISHED'] as const;
export const SITE_BLOCKERS = [
  'COMPANY_NOT_APPROVED',
  'PLAN_REQUIRED',
  'SUBDOMAIN_REQUIRED',
] as const;
export type SiteBlocker = (typeof SITE_BLOCKERS)[number];

/** The seller's `{subdomain}.digimart360.com` label. */
export const subdomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters.')
  .max(40, 'Use at most 40 characters.')
  .regex(
    /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/,
    'Use only letters, numbers and hyphens, not starting or ending with a hyphen.',
  )
  .refine((label) => !RESERVED_SUBDOMAINS.has(label), 'This name is reserved. Try another.');

export function isKnownTemplate(template: string, version: string): boolean {
  const entry = (SITE_TEMPLATES as Record<string, { versions: readonly string[] }>)[template];
  return Boolean(entry?.versions.includes(version));
}

export function latestVersion(template: SiteTemplateId): string {
  return SITE_TEMPLATES[template].versions.at(-1) ?? 'v1';
}

const themeFields = themeConfigSchema.shape;

/**
 * `PATCH /seller/site`: any subset of the theme, merged into the saved theme. (Zod's `.partial()`
 * would refill omitted fields with their defaults and silently reset them, so each default is
 * removed here.) `tagline` and `gaId` accept null to clear them.
 */
export const updateSiteSchema = z.object({
  template: themeFields.template.removeDefault().optional(),
  version: themeFields.version.removeDefault().optional(),
  colors: themeFields.colors.removeDefault().optional(),
  heroBanners: themeFields.heroBanners.removeDefault().optional(),
  tagline: themeFields.tagline.unwrap().nullable().optional(),
  sections: themeFields.sections.removeDefault().optional(),
  gallery: themeFields.gallery.removeDefault().optional(),
  galleryImages: themeFields.galleryImages.removeDefault().optional(),
  certificates: themeFields.certificates.removeDefault().optional(),
  contact: themeFields.contact.removeDefault().optional(),
  social: themeFields.social.removeDefault().optional(),
  seo: themeFields.seo.removeDefault().optional(),
  gaId: themeFields.gaId.unwrap().nullable().optional(),
  /** Claim or change the subdomain. Only while the site is not published. */
  subdomain: subdomainSchema.optional(),
});
export type UpdateSiteInput = z.input<typeof updateSiteSchema>;

/** `GET /seller/site`: everything the "My Website" editor needs. */
export const sellerSiteSchema = z.object({
  status: z.enum(SITE_STATUSES),
  /** What visitors would see right now. */
  state: z.enum(SITE_STATES),
  subdomain: z.string().nullable(),
  /** The address the site is served on, or null before a subdomain is chosen. */
  host: z.string().nullable(),
  customDomain: z.string().nullable(),
  domainVerified: z.boolean(),
  /** The connected custom domain and the DNS records to add; null when none is connected. */
  domain: domainStatusSchema.nullable(),
  /** Whether the plan includes a custom domain, and the lowest tier that does. */
  canConnectDomain: z.boolean(),
  domainMinTier: z.int(),
  /** Suggested subdomain for a seller who has not chosen one. */
  suggestedSubdomain: z.string().nullable(),
  rootDomain: z.string(),
  planName: z.string().nullable(),
  planTier: z.int(),
  minTier: z.int(),
  poweredBy: z.boolean(),
  theme: themeConfigSchema,
  canPublish: z.boolean(),
  blockers: z.array(z.object({ code: z.enum(SITE_BLOCKERS), message: z.string() })),
  templates: z.array(
    z.object({
      id: z.enum(SITE_TEMPLATE_IDS as [SiteTemplateId, ...SiteTemplateId[]]),
      label: z.string(),
      description: z.string(),
      versions: z.array(z.string()),
    }),
  ),
});
export type SellerSite = z.output<typeof sellerSiteSchema>;
