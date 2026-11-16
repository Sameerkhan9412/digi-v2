import { type Prisma } from '@prisma/client';
import { type PrismaService } from '../prisma/prisma.service';
import { type CardsService } from './cards.service';
import { ilikeContains, ilikeExact, PostgresSearchService } from './postgres-search.service';

/** Captures the SQL the service composes, so it can be checked without a database. */
function setup(
  options: { category?: { id: string } | null; rows?: { id: string; total: number }[] } = {},
) {
  const queries: Prisma.Sql[] = [];
  const prisma = {
    category: {
      findFirst: jest
        .fn()
        .mockResolvedValue(options.category === undefined ? { id: 'cat_1' } : options.category),
    },
    $queryRaw: jest.fn((query: Prisma.Sql) => {
      queries.push(query);
      return Promise.resolve(
        query.sql.includes('count(*) OVER()') ? (options.rows ?? []) : [{ total: 7 }],
      );
    }),
  };
  const cards = {
    products: jest.fn((ids: string[]) => Promise.resolve(ids.map((id) => ({ id })))),
    companies: jest.fn((ids: string[]) => Promise.resolve(ids.map((id) => ({ id })))),
    buyLeads: jest.fn((ids: string[]) => Promise.resolve(ids.map((id) => ({ id })))),
  };
  const service = new PostgresSearchService(
    prisma as unknown as PrismaService,
    cards as unknown as CardsService,
  );
  const sqlOf = (index = 0) => queries[index]?.sql.replace(/\s+/g, ' ') ?? '';
  const valuesOf = (index = 0) => queries[index]?.values ?? [];
  return { service, prisma, cards, queries, sqlOf, valuesOf };
}

const page = (offset = 0, limit = 20) => ({ offset, limit, page: Math.floor(offset / limit) + 1 });

describe('LIKE escaping', () => {
  it('escapes wildcards in user input', () => {
    expect(ilikeExact('50%_off\\')).toBe('50\\%\\_off\\\\');
    expect(ilikeContains('CNC')).toBe('%CNC%');
  });
});

describe('PostgresSearchService.products', () => {
  it('combines full-text and trigram matching and ranks by both', async () => {
    const { service, sqlOf, valuesOf } = setup({ rows: [{ id: 'p1', total: 1 }] });
    const result = await service.products({ q: 'cnc lathe', sort: 'relevance', page: page() });
    const sql = sqlOf();
    expect(sql).toContain(`x."searchVector" @@ websearch_to_tsquery('english',`);
    expect(sql).toContain('<% x.name');
    expect(sql).toContain('ts_rank_cd(x."searchVector"');
    expect(sql).toContain('word_similarity(');
    expect(sql).toContain(`x.status = 'ACTIVE'::"ProductStatus"`);
    expect(sql).toContain(`c.status = 'APPROVED'::"CompanyStatus"`);
    expect(valuesOf()).toEqual(expect.arrayContaining(['cnc lathe', 20, 0]));
    expect(result).toMatchObject({ items: [{ id: 'p1' }], total: 1 });
  });

  it('searches the English listing words when the query is a Hinglish synonym', async () => {
    const { service, valuesOf } = setup({ rows: [{ id: 'p1', total: 1 }] });
    await service.products({ q: 'kali mirch', sort: 'relevance', page: page() });
    expect(valuesOf()).toContain(
      '"काली मिर्च" or "kali mirch" or kalimirch or "black pepper" or pepper',
    );
    // The typo-tolerant name match still uses what the user typed.
    expect(valuesOf()).toContain('kali mirch');
  });

  it('applies every filter as a bound parameter', async () => {
    const { service, sqlOf, valuesOf } = setup();
    await service.products({
      category: 'spices',
      city: 'Surat',
      state: 'Gujarat',
      priceMin: 100,
      priceMax: 500,
      businessType: 'MANUFACTURER',
      verified: true,
      exporter: true,
      excludeIds: ['p9'],
      sort: 'price_asc',
      page: page(40),
    });
    const sql = sqlOf();
    expect(sql).toContain(`x."categoryId" IN (SELECT id FROM "Category" WHERE id =`);
    expect(sql).toContain('c.city ILIKE');
    expect(sql).toContain('c.state ILIKE');
    expect(sql).toContain(`COALESCE(x."priceMax", x."priceMin") >=`);
    expect(sql).toContain(`COALESCE(x."priceMin", x."priceMax") <=`);
    expect(sql).toContain(`c."businessType" =`);
    expect(sql).toContain(`c."isVerified" = true`);
    expect(sql).toContain(`c."isExporter" = true`);
    expect(sql).toContain('x.id NOT IN');
    expect(sql).toContain(`ORDER BY x."priceMin" ASC NULLS LAST`);
    expect(valuesOf()).toEqual(
      expect.arrayContaining(['cat_1', 'Surat', 'Gujarat', 100, 500, 'MANUFACTURER', 'p9', 20, 40]),
    );
    // User text never appears in the SQL string itself.
    expect(sql).not.toContain('Surat');
  });

  it('returns nothing (without querying) for an unknown category', async () => {
    const { service, queries } = setup({ category: null });
    const result = await service.products({ category: 'nope', sort: 'newest', page: page() });
    expect(result).toEqual({
      items: [],
      total: 0,
      facets: { categories: [], cities: [], businessTypes: [] },
    });
    expect(queries).toHaveLength(0);
  });

  it('puts featured products, then Gold+ sellers, first when there is no query', async () => {
    const { service, sqlOf } = setup();
    await service.products({ sort: 'relevance', page: page() });
    expect(sqlOf()).toContain(`ORDER BY x."isFeatured" DESC, (c."planTier" >= ?)`);
  });

  it('boosts Gold and Platinum sellers in text relevance (ADR-0015)', async () => {
    const { service, sqlOf } = setup();
    await service.products({ q: 'pepper', sort: 'relevance', page: page() });
    const text = sqlOf().replace(/\s+/g, ' ');
    expect(text).toContain(`* (CASE WHEN c."planTier" >= ?`);
    await service.companies({ q: 'pepper', sort: 'relevance', page: page() });
    expect(sqlOf(1)).toContain(`* (CASE WHEN x."planTier" >= ?`);
  });

  it('builds the homepage carousel from featured and Gold+ products, a few per seller', async () => {
    const { service, queries } = setup();
    await service.featuredForHome(12, new Date('2026-11-12T06:00:00Z'));
    const text = queries[0]!.sql.replace(/\s+/g, ' ');
    expect(text).toContain('PARTITION BY c.id');
    expect(text).toContain(`(x."isFeatured" = true OR c."planTier" >= ?)`);
    expect(queries[0]!.values).toEqual(expect.arrayContaining([2, '2026-11-12', 12]));
  });

  it('counts separately when a page beyond the end is requested', async () => {
    const { service, queries } = setup({ rows: [] });
    const result = await service.products({ sort: 'newest', page: page(200) });
    expect(queries).toHaveLength(2);
    expect(queries[1]?.sql).toContain('SELECT count(*)::int AS total');
    expect(result.total).toBe(7);
  });

  it('computes category, city and business-type facets on request', async () => {
    const { service, queries } = setup();
    await service.products({ q: 'rice', sort: 'relevance', page: page() }, { facets: true });
    const facetSql = queries
      .map((q) => q.sql.replace(/\s+/g, ' '))
      .filter((s) => s.includes('GROUP BY 1, 2'));
    expect(facetSql).toHaveLength(3);
    expect(facetSql.some((s) => s.includes('JOIN "Category" cat'))).toBe(true);
  });
});

describe('PostgresSearchService.companies and buyLeads', () => {
  it('filters companies by category via active products and by export country', async () => {
    const { service, sqlOf, valuesOf } = setup();
    await service.companies({
      category: 'rice',
      exportCountry: 'UAE',
      exporter: true,
      sort: 'name',
      page: page(),
    });
    const sql = sqlOf();
    expect(sql).toContain(`EXISTS (SELECT 1 FROM "Product" p WHERE p."companyId" = x.id`);
    expect(sql).toContain('unnest(x."exportCountries")');
    expect(sql).toContain('ORDER BY x.name ASC');
    expect(valuesOf()).toEqual(expect.arrayContaining(['UAE']));
  });

  it('lists only open buy leads, newest first', async () => {
    const { service, sqlOf } = setup();
    await service.buyLeads({ sort: 'newest', page: page() });
    expect(sqlOf()).toContain(`x.status = 'OPEN'::"RequirementStatus"`);
    expect(sqlOf()).toContain('ORDER BY x."createdAt" DESC');
  });
});
