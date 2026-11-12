import { z } from 'zod';
import { productCardSchema, PRODUCT_SORTS } from './catalog';
import { BUSINESS_TYPES, paginationQuery, queryBoolean, queryText } from './common';
import { companyCardSchema } from './company';

export const SEARCH_TYPES = ['products', 'companies', 'buy-leads'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const BUY_LEAD_SORTS = ['relevance', 'newest'] as const;

/**
 * GET /search: one endpoint for the three tabs. Filters that do not apply to a type are
 * ignored (e.g. price for companies).
 */
export const searchQuerySchema = z
  .object({
    type: z.enum(SEARCH_TYPES).default('products'),
    q: queryText(120),
    category: queryText(120),
    city: queryText(80),
    state: queryText(80),
    priceMin: z.coerce.number().min(0).optional(),
    priceMax: z.coerce.number().min(0).optional(),
    businessType: z.enum(BUSINESS_TYPES).optional(),
    verified: queryBoolean.optional(),
    exporter: queryBoolean.optional(),
    sort: z.enum([...PRODUCT_SORTS, 'name'] as const).default('relevance'),
    ...paginationQuery,
  })
  .refine((v) => v.priceMin === undefined || v.priceMax === undefined || v.priceMin <= v.priceMax, {
    error: 'priceMin must be less than or equal to priceMax',
    path: ['priceMin'],
  });
export type SearchQuery = z.output<typeof searchQuerySchema>;

/** GET /buy-leads */
export const buyLeadListQuerySchema = z.object({
  q: queryText(120),
  category: queryText(120),
  city: queryText(80),
  state: queryText(80),
  sort: z.enum(BUY_LEAD_SORTS).default('newest'),
  ...paginationQuery,
});
export type BuyLeadListQuery = z.output<typeof buyLeadListQuerySchema>;

/** A buy lead as shown publicly: never any contact details. */
export const buyLeadCardSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string().nullable(),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  budget: z.number().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  country: z.string(),
  timeline: z.string().nullable(),
  category: z.object({ name: z.string(), slug: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type BuyLeadCard = z.output<typeof buyLeadCardSchema>;
export const buyLeadListSchema = z.array(buyLeadCardSchema);

export const facetSchema = z.array(
  z.object({ value: z.string(), label: z.string(), count: z.int() }),
);
export type Facet = z.output<typeof facetSchema>;

export const searchFacetsSchema = z.object({
  categories: facetSchema,
  cities: facetSchema,
  businessTypes: facetSchema,
});
export type SearchFacets = z.output<typeof searchFacetsSchema>;

export const searchResultSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('products'),
    items: z.array(productCardSchema),
    facets: searchFacetsSchema,
  }),
  z.object({
    type: z.literal('companies'),
    items: z.array(companyCardSchema),
    facets: searchFacetsSchema,
  }),
  z.object({
    type: z.literal('buy-leads'),
    items: z.array(buyLeadCardSchema),
    facets: searchFacetsSchema,
  }),
]);
export type SearchResult = z.output<typeof searchResultSchema>;

/** GET /search/suggest?q= (autocomplete after 2 characters). */
export const suggestQuerySchema = z.object({ q: z.string().trim().min(2).max(60) });

export const suggestionsSchema = z.object({
  products: z.array(z.object({ name: z.string(), slug: z.string() })),
  categories: z.array(z.object({ name: z.string(), slug: z.string() })),
  companies: z.array(z.object({ name: z.string(), slug: z.string(), city: z.string() })),
});
export type Suggestions = z.output<typeof suggestionsSchema>;
