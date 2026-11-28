import { z } from 'zod';
import { PLAN_TIERS } from './billing';
import { uploadedImageInputSchema } from './schemas/seller';

/**
 * Exporter flipbooks: an animated, shareable catalogue built from the company's products, a PDF
 * brochure or their own images, with page-turn sounds and background music (ADR-0026).
 */
export const FLIPBOOK_RULES = {
  /** Export Package and above. */
  MIN_TIER: PLAN_TIERS.GOLD,
  MAX_PAGES: 40,
  MAX_PRODUCTS_PER_PAGE: 4,
  MAX_PDF_PAGES: 30,
  TITLE_MAX: 80,
  TEXT_MAX: 1200,
} as const;

export const FLIPBOOK_THEME_IDS = ['ocean', 'forest', 'royal', 'sunset', 'graphite'] as const;
export type FlipbookThemeId = (typeof FLIPBOOK_THEME_IDS)[number];

/** `paper` is the page colour, `ink` the text, `cover` the cover and desk colour. */
export const FLIPBOOK_THEMES: Record<
  FlipbookThemeId,
  { label: string; paper: string; ink: string; cover: string; accent: string }
> = {
  ocean: { label: 'Ocean', paper: '#F7FAFB', ink: '#003C48', cover: '#0C6078', accent: '#EB6A0A' },
  forest: {
    label: 'Forest',
    paper: '#F7FAF5',
    ink: '#0F3D2A',
    cover: '#00875A',
    accent: '#C2410C',
  },
  royal: { label: 'Royal', paper: '#FBF8F1', ink: '#2B1B4E', cover: '#4C2A85', accent: '#B8860B' },
  sunset: {
    label: 'Sunset',
    paper: '#FFF9F3',
    ink: '#5A2A0C',
    cover: '#C2410C',
    accent: '#0C6078',
  },
  graphite: {
    label: 'Graphite',
    paper: '#F6F6F4',
    ink: '#1F2933',
    cover: '#27323A',
    accent: '#E9A23B',
  },
};

export const FLIPBOOK_COVER_STYLES = ['image', 'split', 'plain'] as const;
export const FLIPBOOK_PAGE_SOUNDS = ['paper', 'soft', 'book', 'none'] as const;
/** `custom` plays the exporter's own uploaded file. */
export const FLIPBOOK_MUSIC = ['none', 'calm', 'warm', 'bright', 'custom'] as const;
export type FlipbookPageSound = (typeof FLIPBOOK_PAGE_SOUNDS)[number];
export type FlipbookMusic = (typeof FLIPBOOK_MUSIC)[number];
export const FLIPBOOK_WELCOME_LANGUAGES = ['en-IN', 'hi-IN'] as const;
export type FlipbookWelcomeLanguage = (typeof FLIPBOOK_WELCOME_LANGUAGES)[number];

const text = (max: number) => z.string().trim().max(max);
const id = z.string().trim().min(1).max(40);

const cloudinaryImage = uploadedImageInputSchema.refine(
  (image) => image.url.startsWith('https://res.cloudinary.com/'),
  { error: 'Images must be uploads' },
);

export const flipbookPageSchema = z.discriminatedUnion('type', [
  z.object({
    id,
    type: z.literal('cover'),
    title: text(FLIPBOOK_RULES.TITLE_MAX).min(1),
    subtitle: text(160).optional(),
    image: cloudinaryImage.optional(),
  }),
  z.object({
    id,
    type: z.literal('text'),
    heading: text(FLIPBOOK_RULES.TITLE_MAX).min(1),
    body: text(FLIPBOOK_RULES.TEXT_MAX),
  }),
  z.object({
    id,
    type: z.literal('products'),
    heading: text(FLIPBOOK_RULES.TITLE_MAX).optional(),
    productIds: z.array(id).min(1).max(FLIPBOOK_RULES.MAX_PRODUCTS_PER_PAGE),
  }),
  z.object({
    id,
    type: z.literal('image'),
    image: cloudinaryImage,
    caption: text(200).optional(),
  }),
  z.object({
    id,
    type: z.literal('contact'),
    heading: text(FLIPBOOK_RULES.TITLE_MAX).min(1),
    note: text(400).optional(),
  }),
]);
export type FlipbookPage = z.output<typeof flipbookPageSchema>;
export type FlipbookPageType = FlipbookPage['type'];

const audio = z.object({
  url: z
    .url({ protocol: /^https$/ })
    .max(500)
    .refine((u) => u.startsWith('https://res.cloudinary.com/')),
  publicId: z.string().trim().min(1).max(255),
});

export const flipbookWelcomeSchema = z.object({
  /** A start screen with a spoken welcome; browsers need a tap before they allow sound. */
  enabled: z.boolean().default(true),
  /** Spoken greeting; empty uses the standard one. `{company}` is replaced by the company name. */
  text: text(200).default(''),
  language: z.enum(FLIPBOOK_WELCOME_LANGUAGES).default('en-IN'),
  /** The exporter's own recording; used instead of the browser's voice when set. */
  audio: audio.nullable().default(null),
});
export type FlipbookWelcome = z.output<typeof flipbookWelcomeSchema>;

export const flipbookConfigSchema = z.object({
  theme: z.enum(FLIPBOOK_THEME_IDS).default('ocean'),
  coverStyle: z.enum(FLIPBOOK_COVER_STYLES).default('split'),
  pageSound: z.enum(FLIPBOOK_PAGE_SOUNDS).default('paper'),
  music: z.enum(FLIPBOOK_MUSIC).default('none'),
  /** 0 to 1. */
  musicVolume: z.number().min(0).max(1).default(0.35),
  musicFile: audio.nullable().default(null),
  welcome: flipbookWelcomeSchema.default({
    enabled: true,
    text: '',
    language: 'en-IN',
    audio: null,
  }),
});
export type FlipbookConfig = z.output<typeof flipbookConfigSchema>;

export const DEFAULT_FLIPBOOK_CONFIG: FlipbookConfig = flipbookConfigSchema.parse({});

/** `PUT /seller/flipbook`: the whole draft (pages and settings replace what is saved). */
export const updateFlipbookSchema = z
  .object({
    title: text(FLIPBOOK_RULES.TITLE_MAX).min(1),
    pages: z.array(flipbookPageSchema).min(1).max(FLIPBOOK_RULES.MAX_PAGES),
    config: flipbookConfigSchema,
  })
  .superRefine((value, ctx) => {
    const ids = value.pages.map((page) => page.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: 'custom', path: ['pages'], message: 'Each page needs its own id.' });
    }
    if (value.config.music === 'custom' && !value.config.musicFile) {
      ctx.addIssue({
        code: 'custom',
        path: ['config', 'musicFile'],
        message: 'Upload your music file or pick another track.',
      });
    }
  });
export type UpdateFlipbookInput = z.input<typeof updateFlipbookSchema>;

export const FLIPBOOK_BLOCKERS = ['COMPANY_NOT_APPROVED', 'PLAN_REQUIRED', 'NO_PAGES'] as const;
export type FlipbookBlocker = (typeof FLIPBOOK_BLOCKERS)[number];

const sellerFlipbookPages = z.array(z.unknown());

/** `GET /seller/flipbook`. */
export const sellerFlipbookSchema = z.object({
  exists: z.boolean(),
  status: z.enum(['DRAFT', 'PUBLISHED']),
  title: z.string(),
  pages: sellerFlipbookPages,
  config: flipbookConfigSchema,
  slug: z.string(),
  publicPath: z.string(),
  company: z.object({
    name: z.string(),
    logo: z.string().nullable(),
    city: z.string().nullable(),
    state: z.string().nullable(),
  }),
  planName: z.string().nullable(),
  planTier: z.int(),
  minTier: z.int(),
  canPublish: z.boolean(),
  blockers: z.array(z.object({ code: z.enum(FLIPBOOK_BLOCKERS), message: z.string() })),
  /** The company's active products, for the page editor's product picker. */
  products: z.array(z.object({ id: z.string(), name: z.string(), image: z.string().nullable() })),
});
export type SellerFlipbook = Omit<z.output<typeof sellerFlipbookSchema>, 'pages'> & {
  pages: FlipbookPage[];
};

const publicProduct = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  brand: z.string().nullable(),
  priceLabel: z.string().nullable(),
});
export type FlipbookProduct = z.output<typeof publicProduct>;

/** `GET /flipbooks/:slug` (published flipbooks only). Contact details stay masked. */
export const publicFlipbookSchema = z.object({
  title: z.string(),
  config: flipbookConfigSchema,
  pages: z.array(z.unknown()),
  company: z.object({
    name: z.string(),
    slug: z.string(),
    logo: z.string().nullable(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    isVerified: z.boolean(),
  }),
  products: z.array(publicProduct),
});
export type PublicFlipbook = Omit<z.output<typeof publicFlipbookSchema>, 'pages'> & {
  pages: FlipbookPage[];
};

/** The sentence spoken (or shown) as the welcome. */
export function welcomeMessage(
  company: string,
  welcome: Pick<FlipbookWelcome, 'text' | 'language'>,
): string {
  const custom = welcome.text.trim();
  if (custom) return custom.replaceAll('{company}', company);
  return welcome.language === 'hi-IN'
    ? `${company} में आपका स्वागत है। हमारा कैटलॉग देखने के लिए धन्यवाद।`
    : `Welcome to ${company}. Thank you for visiting our catalogue.`;
}

/** Tolerant parse of stored JSON: bad pages are dropped, a bad config falls back to defaults. */
export function parseStoredPages(value: unknown): FlipbookPage[] {
  if (!Array.isArray(value)) return [];
  const pages: FlipbookPage[] = [];
  for (const item of value) {
    const parsed = flipbookPageSchema.safeParse(item);
    if (parsed.success) pages.push(parsed.data);
  }
  return pages;
}

export function parseStoredConfig(value: unknown): FlipbookConfig {
  const parsed = flipbookConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_FLIPBOOK_CONFIG;
}

/**
 * Pages the flipbook shows, in order. A flipbook always starts with a cover; an odd count gets
 * a blank back cover so a two-page spread layout never ends on half a spread.
 */
export type RenderedPage = FlipbookPage | { id: string; type: 'blank' };

export function renderedPages(pages: FlipbookPage[]): RenderedPage[] {
  const out: RenderedPage[] = [...pages];
  if (out.length % 2 === 1) out.push({ id: '__back', type: 'blank' });
  return out;
}

/** A page-turn target: the page number to show on the right, 0-based, clamped to the book. */
export function clampSpread(index: number, pageCount: number): number {
  const last = Math.max(0, pageCount - 1);
  return Math.min(Math.max(0, index), last);
}
