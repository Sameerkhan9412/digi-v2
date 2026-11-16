/**
 * What goes into Meilisearch and how it is queried (ADR-0020). Pure functions only: the worker
 * builds documents with them, the API builds filters and sorts, and both are unit tested
 * without a running Meilisearch.
 */

export const SEARCH_INDEXES = {
  PRODUCTS: 'products',
  COMPANIES: 'companies',
  BUY_LEADS: 'buy_leads',
  CATEGORIES: 'categories',
} as const;
export type SearchIndexName = (typeof SEARCH_INDEXES)[keyof typeof SEARCH_INDEXES];

/** Same ceiling as the API's cursor pagination, so deep pages cannot be requested. */
export const SEARCH_MAX_TOTAL_HITS = 2000;

/* ───────────── documents ───────────── */

export interface ProductDoc {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  categoryName: string;
  categorySlug: string;
  /** The product's category and its parent, so a parent-category filter finds its children. */
  categoryIds: string[];
  companyId: string;
  companyName: string;
  city: string;
  state: string;
  businessType: string;
  isVerified: boolean;
  isExporter: boolean;
  isFeatured: boolean;
  isService: boolean;
  planTier: number;
  /** Lowest and highest price, each falling back to the other; absent when unpriced. */
  priceLow?: number;
  priceHigh?: number;
  views: number;
  /** Unix seconds (sortable). */
  publishedAt: number;
}

export interface CompanyDoc {
  id: string;
  slug: string;
  name: string;
  about: string | null;
  city: string;
  state: string;
  businessType: string;
  isVerified: boolean;
  isExporter: boolean;
  exportCountries: string[];
  categoryIds: string[];
  planTier: number;
  responseRate?: number;
  createdAt: number;
}

export interface BuyLeadDoc {
  id: string;
  title: string;
  description: string | null;
  categoryName: string | null;
  categorySlug: string | null;
  categoryIds: string[];
  city: string | null;
  state: string | null;
  createdAt: number;
}

export interface CategoryDoc {
  id: string;
  name: string;
  slug: string;
  parentName: string | null;
}

/** A Prisma Decimal, or anything that prints as a number. */
type Numeric = { toString(): string } | null;

export interface ProductSource {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  priceMin: Numeric;
  priceMax: Numeric;
  isService: boolean;
  isFeatured: boolean;
  status: string;
  views: number;
  publishedAt: Date | null;
  createdAt: Date;
  category: { id: string; name: string; slug: string; parentId: string | null };
  company: {
    id: string;
    name: string;
    city: string;
    state: string;
    businessType: string;
    isVerified: boolean;
    isExporter: boolean;
    planTier: number;
    status: string;
  };
}

export interface CompanySource {
  id: string;
  slug: string;
  name: string;
  about: string | null;
  city: string;
  state: string;
  businessType: string;
  isVerified: boolean;
  isExporter: boolean;
  exportCountries: string[];
  planTier: number;
  responseRate: number | null;
  status: string;
  createdAt: Date;
}

export interface BuyLeadSource {
  id: string;
  title: string;
  description: string | null;
  city: string | null;
  state: string | null;
  status: string;
  createdAt: Date;
  category: { id: string; name: string; slug: string; parentId: string | null } | null;
}

export interface CategorySource {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  parent: { name: string } | null;
}

const TEXT_LIMIT = 600;
const text = (value: string | null): string | null => (value ? value.slice(0, TEXT_LIMIT) : null);
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
const number = (value: Numeric): number | undefined => {
  if (value === null) return undefined;
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : undefined;
};
const ids = (category: { id: string; parentId: string | null } | null): string[] =>
  category ? [category.id, ...(category.parentId ? [category.parentId] : [])] : [];

/** Only live products of approved sellers are searchable (same rule as the Postgres search). */
export const isProductIndexable = (row: Pick<ProductSource, 'status' | 'company'>): boolean =>
  row.status === 'ACTIVE' && row.company.status === 'APPROVED';
export const isCompanyIndexable = (row: Pick<CompanySource, 'status'>): boolean =>
  row.status === 'APPROVED';
export const isBuyLeadIndexable = (row: Pick<BuyLeadSource, 'status'>): boolean =>
  row.status === 'OPEN';
export const isCategoryIndexable = (row: Pick<CategorySource, 'isActive'>): boolean => row.isActive;

export function toProductDoc(row: ProductSource): ProductDoc {
  const low = number(row.priceMin) ?? number(row.priceMax);
  const high = number(row.priceMax) ?? number(row.priceMin);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    description: text(row.description),
    categoryName: row.category.name,
    categorySlug: row.category.slug,
    categoryIds: ids(row.category),
    companyId: row.company.id,
    companyName: row.company.name,
    city: row.company.city,
    state: row.company.state,
    businessType: row.company.businessType,
    isVerified: row.company.isVerified,
    isExporter: row.company.isExporter,
    isFeatured: row.isFeatured,
    isService: row.isService,
    planTier: row.company.planTier,
    ...(low !== undefined ? { priceLow: low } : {}),
    ...(high !== undefined ? { priceHigh: high } : {}),
    views: row.views,
    publishedAt: seconds(row.publishedAt ?? row.createdAt),
  };
}

export function toCompanyDoc(row: CompanySource, categoryIds: string[]): CompanyDoc {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    about: text(row.about),
    city: row.city,
    state: row.state,
    businessType: row.businessType,
    isVerified: row.isVerified,
    isExporter: row.isExporter,
    exportCountries: row.exportCountries,
    categoryIds,
    planTier: row.planTier,
    ...(row.responseRate !== null ? { responseRate: row.responseRate } : {}),
    createdAt: seconds(row.createdAt),
  };
}

export function toBuyLeadDoc(row: BuyLeadSource): BuyLeadDoc {
  return {
    id: row.id,
    title: row.title,
    description: text(row.description),
    categoryName: row.category?.name ?? null,
    categorySlug: row.category?.slug ?? null,
    categoryIds: ids(row.category),
    city: row.city,
    state: row.state,
    createdAt: seconds(row.createdAt),
  };
}

export function toCategoryDoc(row: CategorySource): CategoryDoc {
  return { id: row.id, name: row.name, slug: row.slug, parentName: row.parent?.name ?? null };
}

/* ───────────── Hindi and trade-term synonyms ───────────── */

/**
 * Listings are written in English, so Hindi queries are bridged with synonyms: each group lists
 * words that mean the same thing (Devanagari, common Hinglish spellings and the English term
 * used in listings). Meilisearch expands a query word to every other word of its group.
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['कपड़ा', 'कपड़े', 'kapda', 'kapde', 'textile', 'fabric', 'cloth'],
  ['वस्त्र', 'परिधान', 'garment', 'apparel', 'readymade'],
  ['साड़ी', 'साडी', 'sari', 'saree'],
  ['सूती', 'कपास', 'cotton'],
  ['धागा', 'सूत', 'dhaga', 'yarn', 'thread'],
  ['मशीन', 'मशीनरी', 'machine', 'machinery'],
  ['पंप', 'पम्प', 'pump'],
  ['मोटर', 'motor'],
  ['सीमेंट', 'cement'],
  ['सरिया', 'tmt', 'steel bar', 'rebar'],
  ['टाइल', 'टाइल्स', 'टाईल', 'tile', 'tiles'],
  ['पेंट', 'रंग', 'paint', 'coating'],
  ['सौर', 'सोलर', 'solar'],
  ['बिजली', 'electrical', 'electric'],
  ['तार', 'केबल', 'cable', 'wire'],
  ['बैटरी', 'battery'],
  ['इन्वर्टर', 'inverter'],
  ['मसाला', 'मसाले', 'masala', 'spice', 'spices'],
  ['चावल', 'chawal', 'rice'],
  ['दाल', 'दालें', 'dal', 'pulses', 'lentils'],
  ['चाय', 'chai', 'tea'],
  ['कॉफी', 'कॉफ़ी', 'coffee'],
  ['मेवा', 'मेवे', 'सूखे मेवे', 'dry fruits', 'dry fruit', 'dryfruit'],
  ['रसायन', 'केमिकल', 'chemical', 'chemicals'],
  ['खाद', 'उर्वरक', 'fertilizer', 'fertiliser'],
  ['प्लास्टिक', 'plastic'],
  ['दवा', 'दवाई', 'चिकित्सा', 'medical', 'medicine'],
  ['आयुर्वेदिक', 'आयुर्वेद', 'ayurvedic', 'ayurveda'],
  ['डिब्बा', 'कार्टन', 'डब्बा', 'carton', 'corrugated box'],
  ['कागज', 'कागज़', 'paper'],
  ['थैला', 'थैली', 'bag', 'bags'],
  ['हस्तशिल्प', 'दस्तकारी', 'handicraft', 'handicrafts'],
  ['पीतल', 'brass'],
  ['लकड़ी', 'wooden', 'wood'],
  ['फर्नीचर', 'furniture'],
  ['कालीन', 'गलीचा', 'carpet', 'rug', 'rugs'],
  ['संगमरमर', 'marble'],
  ['निर्माता', 'manufacturer', 'maker'],
  ['निर्यातक', 'exporter'],
  ['थोक', 'थोक विक्रेता', 'wholesale', 'wholesaler'],
  ['आपूर्तिकर्ता', 'सप्लायर', 'supplier'],
  ['व्यापारी', 'trader', 'dealer'],
  // Spices and foods (the catalogue is full of them).
  ['काली मिर्च', 'kali mirch', 'kalimirch', 'black pepper', 'pepper'],
  ['लाल मिर्च', 'lal mirch', 'lalmirch', 'red chilli', 'red chili', 'chilli', 'chili'],
  ['हल्दी', 'haldi', 'turmeric'],
  ['इलायची', 'elaichi', 'cardamom'],
  ['जीरा', 'जीरे', 'jeera', 'zeera', 'cumin'],
  ['धनिया', 'dhania', 'coriander'],
  ['अदरक', 'सोंठ', 'adrak', 'ginger'],
  ['लौंग', 'laung', 'clove', 'cloves'],
  ['दालचीनी', 'dalchini', 'cinnamon'],
  ['हींग', 'heeng', 'hing', 'asafoetida'],
  ['सरसों', 'sarson', 'mustard'],
  ['गेहूं', 'गेहूँ', 'gehu', 'gehun', 'wheat'],
  ['चीनी', 'शक्कर', 'cheeni', 'shakkar', 'sugar'],
  ['नमक', 'namak', 'salt'],
  ['काजू', 'kaju', 'cashew', 'cashews'],
  ['बादाम', 'badam', 'almond', 'almonds'],
  ['शहद', 'shahad', 'honey'],
  // Materials and goods.
  ['रेशम', 'resham', 'silk'],
  ['ऊन', 'oon', 'wool'],
  ['जूट', 'jute'],
  ['चमड़ा', 'चमड़े', 'chamda', 'leather'],
  ['तांबा', 'ताँबा', 'tamba', 'copper'],
  ['लोहा', 'loha', 'iron'],
  ['स्टील', 'steel'],
  ['खिलौने', 'खिलौना', 'khilone', 'toy', 'toys'],
];

const normaliseTerm = (text: string) => text.trim().toLowerCase().split(/\s+/).join(' ');

let synonymLookup: Map<string, readonly string[]> | undefined;

/**
 * For the PostgreSQL fallback (Meilisearch expands synonyms itself): when the WHOLE query is a
 * synonym word or phrase, returns a `websearch_to_tsquery` string that matches any member of
 * its group (`"kali mirch" or "black pepper" or pepper`). Any other query is returned as typed,
 * so ordinary searches are not changed. A multi-word query that merely contains a synonym is not
 * expanded; Meilisearch handles that case.
 */
export function expandQuery(
  query: string,
  groups: readonly (readonly string[])[] = SYNONYM_GROUPS,
): string {
  const text = normaliseTerm(query);
  if (!text) return query;
  let lookup = groups === SYNONYM_GROUPS ? synonymLookup : undefined;
  if (!lookup) {
    lookup = new Map();
    for (const group of groups) for (const word of group) lookup.set(normaliseTerm(word), group);
    if (groups === SYNONYM_GROUPS) synonymLookup = lookup;
  }
  const group = lookup.get(text);
  if (!group) return query;
  // Quotes inside a word would break the phrase syntax; none of ours have any.
  return group.map((word) => (word.includes(' ') ? `"${word}"` : word)).join(' or ');
}

/** Meilisearch wants `word -> [other words]`; build it both ways from the groups. */
export function buildSynonyms(
  groups: readonly (readonly string[])[] = SYNONYM_GROUPS,
): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};
  for (const group of groups) {
    for (const word of group) {
      const key = word.toLowerCase();
      const others = (map[key] ??= new Set());
      for (const other of group) if (other !== word) others.add(other.toLowerCase());
    }
  }
  return Object.fromEntries(Object.entries(map).map(([word, others]) => [word, [...others]]));
}

/* ───────────── index settings ───────────── */

const SEARCHABLE: Record<SearchIndexName, string[]> = {
  // Order = importance: a match in the name beats one in the description.
  products: ['name', 'brand', 'categoryName', 'companyName', 'description', 'city'],
  companies: ['name', 'city', 'state', 'about'],
  buy_leads: ['title', 'categoryName', 'description', 'city'],
  categories: ['name', 'parentName'],
};

const FILTERABLE: Record<SearchIndexName, string[]> = {
  products: [
    'id',
    'categoryIds',
    'categorySlug',
    'city',
    'state',
    'businessType',
    'isVerified',
    'isExporter',
    'isFeatured',
    'companyId',
    'priceLow',
    'priceHigh',
  ],
  companies: [
    'categoryIds',
    'city',
    'state',
    'businessType',
    'isVerified',
    'isExporter',
    'exportCountries',
  ],
  buy_leads: ['categoryIds', 'categorySlug', 'city', 'state'],
  categories: [],
};

const SORTABLE: Record<SearchIndexName, string[]> = {
  products: ['publishedAt', 'priceLow', 'priceHigh', 'views', 'isFeatured', 'planTier'],
  companies: ['createdAt', 'name', 'planTier', 'isVerified', 'responseRate'],
  buy_leads: ['createdAt'],
  categories: [],
};

export function indexSettings(index: SearchIndexName): Record<string, unknown> {
  return {
    searchableAttributes: SEARCHABLE[index],
    filterableAttributes: FILTERABLE[index],
    sortableAttributes: SORTABLE[index],
    // `sort` first: an explicit sort (price, newest) is not overridden by text relevance.
    // Without one, relevance decides, and the seller's plan tier breaks ties (ADR-0015).
    rankingRules: [
      'sort',
      'words',
      'typo',
      'proximity',
      'attribute',
      'exactness',
      ...(index === 'products' || index === 'companies' ? ['planTier:desc'] : []),
    ],
    typoTolerance: {
      enabled: true,
      minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
    },
    pagination: { maxTotalHits: SEARCH_MAX_TOTAL_HITS },
    faceting: { maxValuesPerFacet: 100 },
    synonyms: buildSynonyms(),
  };
}

/* ───────────── filters and sorts (API side) ───────────── */

/** A string value as Meilisearch filter syntax. */
export const filterValue = (value: string): string => JSON.stringify(value);

export interface ProductFilterInput {
  categoryId?: string;
  city?: string;
  state?: string;
  priceMin?: number;
  priceMax?: number;
  businessType?: string;
  verified?: boolean;
  exporter?: boolean;
  companyId?: string;
  excludeCompanyId?: string;
  excludeIds?: string[];
  featured?: boolean;
}

/** Filters are ANDed. Equality on strings ignores case, like the Postgres ILIKE it replaces. */
export function productFilter(input: ProductFilterInput): string[] {
  const filter: string[] = [];
  if (input.categoryId) filter.push(`categoryIds = ${filterValue(input.categoryId)}`);
  if (input.city) filter.push(`city = ${filterValue(input.city)}`);
  if (input.state) filter.push(`state = ${filterValue(input.state)}`);
  if (input.priceMin !== undefined) filter.push(`priceHigh >= ${input.priceMin}`);
  if (input.priceMax !== undefined) filter.push(`priceLow <= ${input.priceMax}`);
  if (input.businessType) filter.push(`businessType = ${filterValue(input.businessType)}`);
  if (input.verified) filter.push('isVerified = true');
  if (input.exporter) filter.push('isExporter = true');
  if (input.companyId) filter.push(`companyId = ${filterValue(input.companyId)}`);
  if (input.excludeCompanyId) filter.push(`companyId != ${filterValue(input.excludeCompanyId)}`);
  if (input.excludeIds?.length) {
    filter.push(`id NOT IN [${input.excludeIds.map(filterValue).join(', ')}]`);
  }
  if (input.featured) filter.push('isFeatured = true');
  return filter;
}

export interface CompanyFilterInput {
  categoryId?: string;
  city?: string;
  state?: string;
  businessType?: string;
  verified?: boolean;
  exporter?: boolean;
  exportCountry?: string;
}

export function companyFilter(input: CompanyFilterInput): string[] {
  const filter: string[] = [];
  if (input.categoryId) filter.push(`categoryIds = ${filterValue(input.categoryId)}`);
  if (input.city) filter.push(`city = ${filterValue(input.city)}`);
  if (input.state) filter.push(`state = ${filterValue(input.state)}`);
  if (input.businessType) filter.push(`businessType = ${filterValue(input.businessType)}`);
  if (input.verified) filter.push('isVerified = true');
  if (input.exporter) filter.push('isExporter = true');
  if (input.exportCountry) filter.push(`exportCountries = ${filterValue(input.exportCountry)}`);
  return filter;
}

export interface BuyLeadFilterInput {
  categoryId?: string;
  city?: string;
  state?: string;
}

export function buyLeadFilter(input: BuyLeadFilterInput): string[] {
  const filter: string[] = [];
  if (input.categoryId) filter.push(`categoryIds = ${filterValue(input.categoryId)}`);
  if (input.city) filter.push(`city = ${filterValue(input.city)}`);
  if (input.state) filter.push(`state = ${filterValue(input.state)}`);
  return filter;
}

/** `undefined` lets the ranking rules (text relevance, then plan tier) decide. */
export function productSort(sort: string, hasQuery: boolean): string[] | undefined {
  switch (sort) {
    case 'newest':
      return ['publishedAt:desc'];
    case 'price_asc':
      return ['priceLow:asc'];
    case 'price_desc':
      return ['priceHigh:desc'];
    case 'popular':
      return ['views:desc'];
    default:
      return hasQuery ? undefined : ['isFeatured:desc', 'planTier:desc', 'publishedAt:desc'];
  }
}

export function companySort(sort: string, hasQuery: boolean): string[] | undefined {
  switch (sort) {
    case 'newest':
      return ['createdAt:desc'];
    case 'name':
      return ['name:asc'];
    default:
      return hasQuery
        ? undefined
        : ['planTier:desc', 'isVerified:desc', 'responseRate:desc', 'createdAt:desc'];
  }
}

export function buyLeadSort(sort: string, hasQuery: boolean): string[] | undefined {
  return sort === 'relevance' && hasQuery ? undefined : ['createdAt:desc'];
}
