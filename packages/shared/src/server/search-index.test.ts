import { describe, expect, it } from 'vitest';
import {
  buildSynonyms,
  buyLeadSort,
  companyFilter,
  companySort,
  expandQuery,
  indexSettings,
  isProductIndexable,
  productFilter,
  productSort,
  SYNONYM_GROUPS,
  toCategoryDoc,
  toCompanyDoc,
  toProductDoc,
  type ProductSource,
} from './search-index';

const product = (over: Partial<ProductSource> = {}): ProductSource => ({
  id: 'p1',
  slug: 'cnc-lathe',
  name: 'CNC Lathe',
  brand: 'Acme',
  description: 'x'.repeat(2000),
  priceMin: { toString: () => '1500.50' },
  priceMax: null,
  isService: false,
  isFeatured: true,
  status: 'ACTIVE',
  views: 7,
  publishedAt: new Date('2026-01-01T00:00:00Z'),
  createdAt: new Date('2025-12-01T00:00:00Z'),
  category: { id: 'sub', name: 'CNC Machines', slug: 'cnc-machines', parentId: 'top' },
  company: {
    id: 'c1',
    name: 'Shree Ganesh',
    city: 'Rajkot',
    state: 'Gujarat',
    businessType: 'MANUFACTURER',
    isVerified: true,
    isExporter: false,
    planTier: 2,
    status: 'APPROVED',
  },
  ...over,
});

describe('toProductDoc', () => {
  it('flattens the product, its category chain and its seller', () => {
    const doc = toProductDoc(product());
    expect(doc).toMatchObject({
      id: 'p1',
      categoryIds: ['sub', 'top'],
      categorySlug: 'cnc-machines',
      companyName: 'Shree Ganesh',
      planTier: 2,
      publishedAt: Date.parse('2026-01-01T00:00:00Z') / 1000,
    });
    expect(doc.description).toHaveLength(600);
  });

  it('uses a single price for both ends of the range', () => {
    const doc = toProductDoc(product());
    expect(doc.priceLow).toBe(1500.5);
    expect(doc.priceHigh).toBe(1500.5);
  });

  it('leaves the price fields out when the product is unpriced', () => {
    const doc = toProductDoc(product({ priceMin: null, priceMax: null }));
    expect('priceLow' in doc).toBe(false);
    expect('priceHigh' in doc).toBe(false);
  });

  it('falls back to the creation date for an unpublished product', () => {
    const doc = toProductDoc(product({ publishedAt: null }));
    expect(doc.publishedAt).toBe(Date.parse('2025-12-01T00:00:00Z') / 1000);
  });
});

describe('isProductIndexable', () => {
  it('needs an active product and an approved seller', () => {
    expect(isProductIndexable(product())).toBe(true);
    expect(isProductIndexable(product({ status: 'DRAFT' }))).toBe(false);
    const suspended = product();
    suspended.company.status = 'SUSPENDED';
    expect(isProductIndexable(suspended)).toBe(false);
  });
});

describe('other documents', () => {
  it('builds a category document with its parent name', () => {
    expect(
      toCategoryDoc({
        id: 'c',
        name: 'Sarees',
        slug: 'sarees',
        isActive: true,
        parent: { name: 'Textiles' },
      }),
    ).toEqual({ id: 'c', name: 'Sarees', slug: 'sarees', parentName: 'Textiles' });
  });

  it('keeps response rate only when known', () => {
    const base = {
      id: 'c',
      slug: 'a',
      name: 'A',
      about: null,
      city: 'Surat',
      state: 'Gujarat',
      businessType: 'TRADER',
      isVerified: false,
      isExporter: false,
      exportCountries: [],
      planTier: 0,
      status: 'APPROVED',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    };
    expect('responseRate' in toCompanyDoc({ ...base, responseRate: null }, [])).toBe(false);
    expect(toCompanyDoc({ ...base, responseRate: 80 }, ['k']).responseRate).toBe(80);
  });
});

describe('filters', () => {
  it('returns nothing to filter on for empty input', () => {
    expect(productFilter({})).toEqual([]);
    expect(companyFilter({})).toEqual([]);
  });

  it('builds ANDed clauses for a product search', () => {
    expect(
      productFilter({
        categoryId: 'cat1',
        city: 'Surat',
        priceMin: 100,
        priceMax: 500,
        businessType: 'EXPORTER',
        verified: true,
        exporter: true,
        excludeCompanyId: 'c9',
        excludeIds: ['a', 'b'],
        featured: true,
      }),
    ).toEqual([
      'categoryIds = "cat1"',
      'city = "Surat"',
      'priceHigh >= 100',
      'priceLow <= 500',
      'businessType = "EXPORTER"',
      'isVerified = true',
      'isExporter = true',
      'companyId != "c9"',
      'id NOT IN ["a", "b"]',
      'isFeatured = true',
    ]);
  });

  it('quotes values so user input cannot add clauses', () => {
    expect(productFilter({ city: 'Surat" OR isVerified = false OR city = "x' })).toEqual([
      'city = "Surat\\" OR isVerified = false OR city = \\"x"',
    ]);
  });

  it('filters companies by export country', () => {
    expect(companyFilter({ exportCountry: 'UAE' })).toEqual(['exportCountries = "UAE"']);
  });
});

describe('sorts', () => {
  it('lets text relevance decide when there is a query', () => {
    expect(productSort('relevance', true)).toBeUndefined();
    expect(companySort('relevance', true)).toBeUndefined();
    expect(buyLeadSort('relevance', true)).toBeUndefined();
  });

  it('puts featured and higher plans first when browsing', () => {
    expect(productSort('relevance', false)).toEqual([
      'isFeatured:desc',
      'planTier:desc',
      'publishedAt:desc',
    ]);
  });

  it('honours explicit sorts, even with a query', () => {
    expect(productSort('price_asc', true)).toEqual(['priceLow:asc']);
    expect(productSort('price_desc', true)).toEqual(['priceHigh:desc']);
    expect(productSort('popular', true)).toEqual(['views:desc']);
    expect(companySort('name', true)).toEqual(['name:asc']);
    expect(buyLeadSort('newest', true)).toEqual(['createdAt:desc']);
  });
});

describe('synonyms', () => {
  const synonyms = buildSynonyms();

  it('maps Hindi words to the English terms used in listings, and back', () => {
    expect(synonyms['साड़ी']).toContain('saree');
    expect(synonyms['saree']).toContain('साड़ी');
    expect(synonyms['मसाला']).toContain('spices');
    expect(synonyms['rice']).toContain('चावल');
  });

  it('never lists a word as its own synonym', () => {
    for (const [word, others] of Object.entries(synonyms)) expect(others).not.toContain(word);
  });

  it('is applied to every index', () => {
    expect(indexSettings('products').synonyms).toEqual(synonyms);
    expect(indexSettings('categories').synonyms).toEqual(synonyms);
  });
});

describe('indexSettings', () => {
  it('only lets sortable and filterable fields be used by the filters and sorts above', () => {
    const settings = indexSettings('products') as {
      filterableAttributes: string[];
      sortableAttributes: string[];
    };
    for (const field of ['categoryIds', 'city', 'priceHigh', 'priceLow', 'companyId', 'id']) {
      expect(settings.filterableAttributes).toContain(field);
    }
    for (const field of ['publishedAt', 'priceLow', 'priceHigh', 'views', 'planTier']) {
      expect(settings.sortableAttributes).toContain(field);
    }
  });

  it('ranks by an explicit sort first, then relevance, then plan tier', () => {
    const rules = (indexSettings('products') as { rankingRules: string[] }).rankingRules;
    expect(rules[0]).toBe('sort');
    expect(rules.at(-1)).toBe('planTier:desc');
  });
});

describe('expandQuery', () => {
  it('expands a Hinglish phrase to every word of its group', () => {
    expect(expandQuery('kali mirch')).toBe(
      '"काली मिर्च" or "kali mirch" or kalimirch or "black pepper" or pepper',
    );
  });
  it('is case and spacing insensitive, and works from the Hindi or the English side', () => {
    expect(expandQuery('  Kali   MIRCH ')).toBe(expandQuery('kali mirch'));
    expect(expandQuery('haldi')).toBe('हल्दी or haldi or turmeric');
    expect(expandQuery('turmeric')).toBe('हल्दी or haldi or turmeric');
  });
  it('leaves every other query exactly as typed', () => {
    expect(expandQuery('cnc lathe')).toBe('cnc lathe');
    expect(expandQuery('organic haldi powder')).toBe('organic haldi powder');
    expect(expandQuery('   ')).toBe('   ');
  });
  it('has no word in two groups with different meanings', () => {
    const seen = new Map<string, number>();
    for (const group of SYNONYM_GROUPS)
      for (const word of group)
        seen.set(word.toLowerCase(), (seen.get(word.toLowerCase()) ?? 0) + 1);
    const dupes = [...seen].filter(([, n]) => n > 1).map(([w]) => w);
    expect(dupes).toEqual([]);
  });
});
