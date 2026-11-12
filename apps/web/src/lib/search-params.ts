import { BUSINESS_TYPES, SEARCH_TYPES, type SearchType } from '@digimart/shared';

export type RawSearchParams = Record<string, string | string[] | undefined>;

export const PAGE_SIZE = 24;

const first = (value: string | string[] | undefined): string | undefined => {
  const v = Array.isArray(value) ? value[0] : value;
  const trimmed = v?.trim();
  return trimmed ? trimmed.slice(0, 120) : undefined;
};

const number = (value: string | string[] | undefined): number | undefined => {
  const v = first(value);
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export const PRODUCT_SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'popular', label: 'Most viewed' },
] as const;

export const COMPANY_SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name (A–Z)' },
] as const;

export const BUY_LEAD_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'relevance', label: 'Relevance' },
] as const;

export function sortOptionsFor(type: SearchType) {
  return type === 'companies'
    ? COMPANY_SORT_OPTIONS
    : type === 'buy-leads'
      ? BUY_LEAD_SORT_OPTIONS
      : PRODUCT_SORT_OPTIONS;
}

export interface CatalogFilters {
  type: SearchType;
  q?: string;
  category?: string;
  city?: string;
  state?: string;
  priceMin?: number;
  priceMax?: number;
  businessType?: (typeof BUSINESS_TYPES)[number];
  verified?: true;
  exporter?: true;
  sort: string;
  page: number;
}

/** Turns untrusted URL params into a clean, API-valid filter object (invalid values dropped). */
export function parseFilters(
  params: RawSearchParams,
  defaults: Partial<CatalogFilters> = {},
): CatalogFilters {
  const typeParam = first(params.type);
  const type = (SEARCH_TYPES as readonly string[]).includes(typeParam ?? '')
    ? (typeParam as SearchType)
    : (defaults.type ?? 'products');
  const businessTypeParam = first(params.businessType);
  const sortParam = first(params.sort);
  const allowedSorts = sortOptionsFor(type).map((o) => o.value as string);
  let priceMin = number(params.priceMin);
  let priceMax = number(params.priceMax);
  if (priceMin !== undefined && priceMax !== undefined && priceMin > priceMax)
    [priceMin, priceMax] = [priceMax, priceMin];
  const page = Math.min(100, Math.max(1, Math.floor(number(params.page) ?? 1)));

  return {
    type,
    q: first(params.q),
    category: first(params.category) ?? defaults.category,
    city: first(params.city),
    state: first(params.state),
    priceMin,
    priceMax,
    businessType: (BUSINESS_TYPES as readonly string[]).includes(businessTypeParam ?? '')
      ? (businessTypeParam as CatalogFilters['businessType'])
      : undefined,
    verified: first(params.verified) === 'true' ? true : undefined,
    exporter: first(params.exporter) === 'true' ? true : undefined,
    sort: allowedSorts.includes(sortParam ?? '')
      ? (sortParam as string)
      : (allowedSorts[0] ?? 'relevance'),
    page,
  };
}

/** Builds a URL for `pathname` with the filters, dropping defaults and empty values. */
export function filtersHref(
  pathname: string,
  filters: Partial<CatalogFilters>,
  omit: (keyof CatalogFilters)[] = [],
): string {
  const params = new URLSearchParams();
  const entries: [keyof CatalogFilters, string | number | undefined][] = [
    ['q', filters.q],
    ['type', filters.type && filters.type !== 'products' ? filters.type : undefined],
    ['category', filters.category],
    ['city', filters.city],
    ['state', filters.state],
    ['priceMin', filters.priceMin],
    ['priceMax', filters.priceMax],
    ['businessType', filters.businessType],
    ['verified', filters.verified ? 'true' : undefined],
    ['exporter', filters.exporter ? 'true' : undefined],
    [
      'sort',
      filters.sort && filters.sort !== sortOptionsFor(filters.type ?? 'products')[0].value
        ? filters.sort
        : undefined,
    ],
    ['page', filters.page && filters.page > 1 ? filters.page : undefined],
  ];
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '' && !omit.includes(key)) params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function hasActiveFilters(filters: CatalogFilters): boolean {
  return Boolean(
    filters.city ||
    filters.state ||
    filters.priceMin !== undefined ||
    filters.priceMax !== undefined ||
    filters.businessType ||
    filters.verified ||
    filters.exporter,
  );
}
