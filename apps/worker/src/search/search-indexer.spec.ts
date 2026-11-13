import { type PrismaService } from '../prisma/prisma.service';
import { type CursorStore, type SearchEngine, SearchIndexer } from './search-indexer';

const UPDATED = new Date('2026-11-16T10:00:00Z');

const product = (id: string, over: Record<string, unknown> = {}, companyStatus = 'APPROVED') => ({
  id,
  slug: `slug-${id}`,
  name: `Product ${id}`,
  brand: null,
  description: null,
  priceMin: null,
  priceMax: null,
  isService: false,
  isFeatured: false,
  status: 'ACTIVE',
  views: 0,
  publishedAt: UPDATED,
  createdAt: UPDATED,
  updatedAt: UPDATED,
  category: { id: 'sub', name: 'Sub', slug: 'sub', parentId: 'top' },
  company: {
    id: 'c1',
    name: 'Acme',
    city: 'Surat',
    state: 'Gujarat',
    businessType: 'MANUFACTURER',
    isVerified: false,
    isExporter: false,
    planTier: 0,
    status: companyStatus,
  },
  ...over,
});

type Rows = Record<string, unknown[]>;

function setup(rows: Rows = {}, present: string[] = []) {
  const calls: Record<string, unknown[]> = {};
  const model = (name: string) => ({
    findMany: jest.fn((args: unknown) => {
      (calls[name] ??= []).push(args);
      // The seller-category lookup is the only product query that uses `distinct`.
      const distinct = (args as { distinct?: unknown }).distinct;
      return Promise.resolve(rows[distinct ? 'productCategories' : name] ?? []);
    }),
  });
  const prisma = {
    category: model('category'),
    company: model('company'),
    product: model('product'),
    requirement: model('requirement'),
  } as unknown as PrismaService;

  const added: Record<string, { id: string }[]> = {};
  const deleted: Record<string, string[]> = {};
  const meili: SearchEngine = {
    ensureIndex: jest.fn(() => Promise.resolve()),
    addDocuments: jest.fn((index: string, docs: object[]) => {
      (added[index] ??= []).push(...(docs as { id: string }[]));
      return Promise.resolve({ taskUid: 1 });
    }),
    deleteDocuments: jest.fn((index: string, ids: string[]) => {
      (deleted[index] ??= []).push(...ids);
      return Promise.resolve({ taskUid: 2 });
    }),
    documentIds: jest.fn((_index: string, _offset: number, _limit: number) =>
      Promise.resolve({ ids: present, total: present.length }),
    ),
    clear: jest.fn((_index: string) => Promise.resolve({ taskUid: 3 })),
  };
  const values = new Map<string, string>();
  const store: CursorStore = {
    get: (key) => Promise.resolve(values.get(key) ?? null),
    set: (key, value) => Promise.resolve(values.set(key, value)),
    del: (...keys) => Promise.resolve(keys.forEach((key) => values.delete(key))),
  };
  return { indexer: new SearchIndexer(prisma, meili, store), meili, added, deleted, values, calls };
}

describe('SearchIndexer.sync', () => {
  it('creates the indexes with their settings once', async () => {
    const { indexer, meili } = setup();
    await indexer.sync();
    await indexer.sync();
    expect(meili.ensureIndex).toHaveBeenCalledTimes(4);
  });

  it('adds live products and removes ones that are no longer public', async () => {
    const { indexer, added, deleted } = setup({
      product: [product('p1'), product('p2', { status: 'DRAFT' }), product('p3', {}, 'SUSPENDED')],
    });
    const report = await indexer.sync();
    expect(added.products?.map((d) => d.id)).toEqual(['p1']);
    expect(deleted.products).toEqual(['p2', 'p3']);
    expect(report.indexed).toBeGreaterThanOrEqual(1);
    expect(report.removed).toBeGreaterThanOrEqual(2);
  });

  it('saves its position and resumes from it', async () => {
    const first = setup({ product: [product('p1')] });
    await first.indexer.sync();
    expect(first.values.get('search:cursor:v1:products')).toBe(`${UPDATED.toISOString()}|p1`);

    const second = setup();
    second.values.set('search:cursor:v1:products', `${UPDATED.toISOString()}|p1`);
    await second.indexer.sync();
    expect(second.calls.product?.[0]).toMatchObject({
      where: {
        OR: [{ updatedAt: { gt: UPDATED } }, { updatedAt: UPDATED, id: { gt: 'p1' } }],
      },
    });
  });

  it('indexes a company with the categories of its live products', async () => {
    const { indexer, added } = setup({
      company: [
        {
          id: 'c1',
          slug: 'acme',
          name: 'Acme',
          about: null,
          city: 'Surat',
          state: 'Gujarat',
          businessType: 'MANUFACTURER',
          isVerified: true,
          isExporter: false,
          exportCountries: [],
          planTier: 2,
          responseRate: null,
          status: 'APPROVED',
          createdAt: UPDATED,
          updatedAt: UPDATED,
        },
      ],
      productCategories: [{ companyId: 'c1', category: { id: 'sub', parentId: 'top' } }],
    });
    await indexer.sync();
    expect(added.companies?.[0]).toMatchObject({
      id: 'c1',
      planTier: 2,
      categoryIds: ['sub', 'top'],
    });
  });

  it('refreshes a changed seller’s products', async () => {
    const { indexer, calls } = setup({
      company: [
        {
          id: 'c1',
          slug: 'acme',
          name: 'Acme',
          about: null,
          city: 'Surat',
          state: 'Gujarat',
          businessType: 'MANUFACTURER',
          isVerified: false,
          isExporter: false,
          exportCountries: [],
          planTier: 0,
          responseRate: null,
          status: 'SUSPENDED',
          createdAt: UPDATED,
          updatedAt: UPDATED,
        },
      ],
    });
    await indexer.sync();
    expect(calls.product).toContainEqual(
      expect.objectContaining({ where: { companyId: { in: ['c1'] } } }),
    );
  });
});

describe('SearchIndexer.reconcile', () => {
  it('removes entries whose row is gone and adds rows that are missing', async () => {
    const { indexer, added, deleted } = setup(
      // Everything the database says should be public (and what byIds returns):
      { product: [product('p1'), product('p2')] },
      ['p2', 'gone'],
    );
    await indexer.reconcile();
    expect(deleted.products).toContain('gone');
    expect(added.products?.map((d) => d.id)).toContain('p1');
  });
});

describe('SearchIndexer.reindex', () => {
  it('clears every index and the saved positions, then copies again', async () => {
    const { indexer, meili, values } = setup({ product: [product('p1')] });
    values.set('search:cursor:v1:products', 'old|old');
    await indexer.reindex();
    expect(meili.clear).toHaveBeenCalledTimes(4);
    expect(values.get('search:cursor:v1:products')).toBe(`${UPDATED.toISOString()}|p1`);
  });
});
