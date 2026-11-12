import { z } from 'zod';
import { productCardSchema } from './catalog';
import { imageSchema } from './common';
import { companyCardSchema } from './company';
import { buyLeadCardSchema } from './search';

const categoryTileSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  image: imageSchema.nullable(),
  icon: z.string().nullable(),
});

/** GET /home: every homepage block in one call (cached 5 minutes). */
export const homeSchema = z.object({
  banners: z.array(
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
  stats: z.array(z.object({ key: z.string(), label: z.string(), value: z.string() })),
  trendingCategories: z.array(categoryTileSchema),
  browseCategories: z.array(
    categoryTileSchema.extend({
      children: z.array(z.object({ name: z.string(), slug: z.string() })),
    }),
  ),
  featuredProducts: z.array(productCardSchema),
  latestBuyLeads: z.array(buyLeadCardSchema),
  topExporters: z.array(companyCardSchema),
  brands: z.array(
    z.object({ id: z.string(), name: z.string(), logo: z.string(), href: z.string().nullable() }),
  ),
  testimonials: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      company: z.string().nullable(),
      role: z.enum(['BUYER', 'SELLER']),
      quote: z.string(),
      avatar: z.string().nullable(),
    }),
  ),
  topCities: z.array(z.object({ name: z.string(), companyCount: z.int() })),
});
export type Home = z.output<typeof homeSchema>;

export const cmsPageSchema = z.object({
  slug: z.string(),
  title: z.string(),
  /** Markdown subset: #/## headings, paragraphs, - lists, **bold**. Rendered escaped. */
  body: z.string(),
  metaDescription: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type CmsPage = z.output<typeof cmsPageSchema>;
