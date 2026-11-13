import { type MeiliClient, type MeiliSearchResult } from '@digimart/shared/server';
import { type PrismaService } from '../prisma/prisma.service';
import { type CardsService } from './cards.service';
import { MeilisearchService } from './meilisearch.service';
import { type PostgresSearchService } from './postgres-search.service';
import { EMPTY_FACETS, type ProductSearchParams } from './search.types';

const params = (over: Partial<ProductSearchParams> = {}): ProductSearchParams => ({
  sort: 'relevance',
  page: { offset: 0, limit: 20, page: 1 },
  ...over,
});

function setup(search: jest.Mock<Promise<MeiliSearchResult>, [string, Record<string, unknown>]>) {
  const meili = { search, multiSearch: jest.fn() } as unknown as MeiliClient;
  const fallbackResult = { items: [], total: -1, facets: EMPTY_FACETS };
  const fallback = {
    products: jest.fn(() => Promise.resolve(fallbackResult)),
    suggest: jest.fn(() => Promise.resolve({ products: [], categories: [], companies: [] })),
    featuredForHome: jest.fn(() => Promise.resolve([])),
  } as unknown as PostgresSearchService;
  const cards = {
    products: jest.fn((ids: string[]) => Promise.resolve(ids.map((id) => ({ id })))),
  } as unknown as CardsService;
  const prisma = {
    category: {
      findFirst: jest.fn(() => Promise.resolve({ id: 'cat1' })),
      findMany: jest.fn(() => Promise.resolve([{ slug: 'sarees', name: 'Sarees' }])),
    },
  } as unknown as PrismaService;
  let clock = 1_000;
  const service = new MeilisearchService(meili, fallback, cards, prisma, () => clock);
  return {
    service,
    fallback,
    cards,
    prisma,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const hits = (ids: string[], extra: Partial<MeiliSearchResult> = {}) =>
  Promise.resolve({ hits: ids.map((id) => ({ id })), estimatedTotalHits: 42, ...extra });

describe('MeilisearchService.products', () => {
  it('sends the query, filters and page, and hydrates the cards in Meilisearch order', async () => {
    const search = jest.fn((_index: string, _body: Record<string, unknown>) => hits(['b', 'a']));
    const { service, cards } = setup(search);

    const page = await service.products(
      params({
        q: 'साड़ी',
        category: 'sarees',
        city: 'Surat',
        page: { offset: 20, limit: 10, page: 3 },
      }),
    );

    expect(search).toHaveBeenCalledWith(
      'products',
      expect.objectContaining({
        q: 'साड़ी',
        filter: ['categoryIds = "cat1"', 'city = "Surat"'],
        offset: 20,
        limit: 10,
        sort: undefined,
      }),
    );
    expect(cards.products).toHaveBeenCalledWith(['b', 'a']);
    expect(page.items.map((i) => i.id)).toEqual(['b', 'a']);
    expect(page.total).toBe(42);
  });

  it('turns facet counts into labelled lists, biggest first', async () => {
    const search = jest.fn((_i: string, _b: Record<string, unknown>) =>
      hits(['a'], {
        facetDistribution: {
          categorySlug: { sarees: 3, unknown: 1 },
          city: { Surat: 2, Delhi: 5 },
          businessType: { MANUFACTURER: 4 },
        },
      }),
    );
    const { service } = setup(search);
    const { facets } = await service.products(params(), { facets: true });
    expect(facets.categories).toEqual([
      { value: 'sarees', label: 'Sarees', count: 3 },
      { value: 'unknown', label: 'unknown', count: 1 },
    ]);
    expect(facets.cities.map((c) => c.value)).toEqual(['Delhi', 'Surat']);
    expect(facets.businessTypes[0]).toMatchObject({ value: 'MANUFACTURER', count: 4 });
    expect(facets.businessTypes[0]?.label).not.toBe('MANUFACTURER');
  });

  it('answers an unknown category with nothing, without asking Meilisearch', async () => {
    const search = jest.fn((_i: string, _b: Record<string, unknown>) => hits([]));
    const { service, prisma } = setup(search);
    (prisma.category.findFirst as jest.Mock).mockResolvedValueOnce(null);
    const page = await service.products(params({ category: 'nope' }));
    expect(page.total).toBe(0);
    expect(search).not.toHaveBeenCalled();
  });

  it('falls back to PostgreSQL when Meilisearch fails, then skips it for a while', async () => {
    const search = jest.fn((_i: string, _b: Record<string, unknown>) =>
      Promise.reject(new Error('connection refused')),
    );
    const { service, fallback, advance } = setup(search);

    expect((await service.products(params())).total).toBe(-1);
    expect(search).toHaveBeenCalledTimes(1);

    await service.products(params());
    expect(search).toHaveBeenCalledTimes(1); // cool-off: no second attempt
    expect(fallback.products).toHaveBeenCalledTimes(2);

    advance(31_000);
    await service.products(params());
    expect(search).toHaveBeenCalledTimes(2); // tried again after the cool-off
  });

  it('leaves the daily featured pick to PostgreSQL', async () => {
    const { service, fallback } = setup(jest.fn());
    await service.featuredForHome(8);
    expect(fallback.featuredForHome).toHaveBeenCalledWith(8, undefined);
  });
});
