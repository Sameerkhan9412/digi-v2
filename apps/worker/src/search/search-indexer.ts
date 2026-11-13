import {
  type BuyLeadSource,
  type CategorySource,
  type CompanySource,
  indexSettings,
  isBuyLeadIndexable,
  isCategoryIndexable,
  isCompanyIndexable,
  isProductIndexable,
  type MeiliClient,
  type ProductSource,
  SEARCH_INDEXES,
  type SearchIndexName,
  toBuyLeadDoc,
  toCategoryDoc,
  toCompanyDoc,
  toProductDoc,
} from '@digimart/shared/server';
import { type PrismaService } from '../prisma/prisma.service';

/** Rows per round trip to the database and to Meilisearch. */
export const BATCH = 500;
/** One run copies at most this many batches, so a huge backlog never blocks the queue. */
const MAX_BATCHES_PER_RUN = 20;
const ID_PAGE = 1000;

export type SearchEngine = Pick<
  MeiliClient,
  'ensureIndex' | 'addDocuments' | 'deleteDocuments' | 'documentIds' | 'clear'
>;

/** Where the sync position is remembered (Redis in production). */
export interface CursorStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
}

/** Position in `(updatedAt, id)` order: rows after it have not been copied yet. */
interface Cursor {
  at: Date;
  id: string;
}

export interface SyncReport {
  indexed: number;
  removed: number;
}

const cursorKey = (index: SearchIndexName) => `search:cursor:v1:${index}`;
const encode = (c: Cursor) => `${c.at.toISOString()}|${c.id}`;
function decode(value: string | null): Cursor | null {
  if (!value) return null;
  const [at, id] = value.split('|');
  return at && id ? { at: new Date(at), id } : null;
}
const after = (cursor: Cursor | null) =>
  cursor
    ? {
        OR: [{ updatedAt: { gt: cursor.at } }, { updatedAt: cursor.at, id: { gt: cursor.id } }],
      }
    : {};
const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

const categoryRef = { select: { id: true, name: true, slug: true, parentId: true } } as const;
const productSelect = {
  id: true,
  slug: true,
  name: true,
  brand: true,
  description: true,
  priceMin: true,
  priceMax: true,
  isService: true,
  isFeatured: true,
  status: true,
  views: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  category: categoryRef,
  company: {
    select: {
      id: true,
      name: true,
      city: true,
      state: true,
      businessType: true,
      isVerified: true,
      isExporter: true,
      planTier: true,
      status: true,
    },
  },
} as const;
const companySelect = {
  id: true,
  slug: true,
  name: true,
  about: true,
  city: true,
  state: true,
  businessType: true,
  isVerified: true,
  isExporter: true,
  exportCountries: true,
  planTier: true,
  responseRate: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;
const leadSelect = {
  id: true,
  title: true,
  description: true,
  city: true,
  state: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  category: categoryRef,
} as const;
const categorySelect = {
  id: true,
  name: true,
  slug: true,
  isActive: true,
  updatedAt: true,
  parent: { select: { name: true } },
} as const;

type Timestamped = { id: string; updatedAt: Date };

/** How one kind of row becomes documents in one index. */
interface Entity<Row extends Timestamped> {
  index: SearchIndexName;
  changed(cursor: Cursor | null, take: number): Promise<Row[]>;
  byIds(ids: string[]): Promise<Row[]>;
  /** Ids of every row that should be in the index (for the nightly reconcile). */
  indexableIds(): Promise<string[]>;
  isIndexable(row: Row): boolean;
  docs(rows: Row[]): Promise<object[]>;
}

/**
 * Keeps Meilisearch in step with PostgreSQL (ADR-0020). The database stays the source of truth:
 * rows are copied by `(updatedAt, id)` order from a saved position, so nothing needs to emit
 * events and a missed run only delays the index.
 *
 * - `sync` copies rows changed since the last run; a row that stopped being public is removed.
 * - Changes ripple: a seller's change refreshes their products, a category's change its
 *   products and buy leads, and a product's change refreshes its seller's categories.
 * - `reconcile` compares ids both ways, catching what updates cannot: hard deletes.
 * - `reindex` forgets the position and starts over.
 */
export class SearchIndexer {
  private ready = false;
  private readonly categories: Entity<CategorySource & Timestamped>;
  private readonly companies: Entity<CompanySource & Timestamped>;
  private readonly products: Entity<ProductSource & Timestamped>;
  private readonly leads: Entity<BuyLeadSource & Timestamped>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly meili: SearchEngine,
    private readonly store: CursorStore,
  ) {
    const db = prisma;

    this.categories = {
      index: SEARCH_INDEXES.CATEGORIES,
      changed: (cursor, take) =>
        db.category.findMany({
          where: after(cursor),
          select: categorySelect,
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          take,
        }),
      byIds: (ids) => db.category.findMany({ where: { id: { in: ids } }, select: categorySelect }),
      indexableIds: async () =>
        (await db.category.findMany({ where: { isActive: true }, select: { id: true } })).map(
          (r) => r.id,
        ),
      isIndexable: isCategoryIndexable,
      docs: (rows) => Promise.resolve(rows.map(toCategoryDoc)),
    };

    this.companies = {
      index: SEARCH_INDEXES.COMPANIES,
      changed: (cursor, take) =>
        db.company.findMany({
          where: after(cursor),
          select: companySelect,
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          take,
        }),
      byIds: (ids) => db.company.findMany({ where: { id: { in: ids } }, select: companySelect }),
      indexableIds: async () =>
        (await db.company.findMany({ where: { status: 'APPROVED' }, select: { id: true } })).map(
          (r) => r.id,
        ),
      isIndexable: isCompanyIndexable,
      docs: async (rows) => {
        const categoryIds = await this.companyCategoryIds(rows.map((r) => r.id));
        return rows.map((row) => toCompanyDoc(row, categoryIds.get(row.id) ?? []));
      },
    };

    this.products = {
      index: SEARCH_INDEXES.PRODUCTS,
      changed: (cursor, take) =>
        db.product.findMany({
          where: after(cursor),
          select: productSelect,
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          take,
        }),
      byIds: (ids) => db.product.findMany({ where: { id: { in: ids } }, select: productSelect }),
      indexableIds: async () =>
        (
          await db.product.findMany({
            where: { status: 'ACTIVE', company: { status: 'APPROVED' } },
            select: { id: true },
          })
        ).map((r) => r.id),
      isIndexable: isProductIndexable,
      docs: (rows) => Promise.resolve(rows.map(toProductDoc)),
    };

    this.leads = {
      index: SEARCH_INDEXES.BUY_LEADS,
      changed: (cursor, take) =>
        db.requirement.findMany({
          where: after(cursor),
          select: leadSelect,
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          take,
        }),
      byIds: (ids) => db.requirement.findMany({ where: { id: { in: ids } }, select: leadSelect }),
      indexableIds: async () =>
        (await db.requirement.findMany({ where: { status: 'OPEN' }, select: { id: true } })).map(
          (r) => r.id,
        ),
      isIndexable: isBuyLeadIndexable,
      docs: (rows) => Promise.resolve(rows.map(toBuyLeadDoc)),
    };
  }

  /** Creates the indexes and applies their settings. Cheap and safe to repeat. */
  async setup(): Promise<void> {
    for (const index of Object.values(SEARCH_INDEXES)) {
      await this.meili.ensureIndex(index, indexSettings(index));
    }
    this.ready = true;
  }

  private async ensureReady(): Promise<void> {
    if (!this.ready) await this.setup();
  }

  /** Product categories (and their parents) of each seller's live products. */
  private async companyCategoryIds(companyIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, Set<string>>();
    if (companyIds.length === 0) return new Map();
    const rows = await this.prisma.product.findMany({
      where: { companyId: { in: companyIds }, status: 'ACTIVE' },
      select: { companyId: true, category: { select: { id: true, parentId: true } } },
      distinct: ['companyId', 'categoryId'],
    });
    for (const row of rows) {
      const set = map.get(row.companyId) ?? new Set<string>();
      set.add(row.category.id);
      if (row.category.parentId) set.add(row.category.parentId);
      map.set(row.companyId, set);
    }
    return new Map([...map].map(([id, set]): [string, string[]] => [id, [...set]]));
  }

  /** Writes rows that are public and removes rows that are not. */
  private async apply<Row extends Timestamped>(
    entity: Entity<Row>,
    rows: Row[],
  ): Promise<SyncReport> {
    const live = rows.filter((row) => entity.isIndexable(row));
    const gone = rows.filter((row) => !entity.isIndexable(row)).map((row) => row.id);
    if (live.length) await this.meili.addDocuments(entity.index, await entity.docs(live));
    if (gone.length) await this.meili.deleteDocuments(entity.index, gone);
    return { indexed: live.length, removed: gone.length };
  }

  /** Re-applies rows by id, in batches. */
  private async refresh<Row extends Timestamped>(
    entity: Entity<Row>,
    ids: string[],
  ): Promise<SyncReport> {
    const total: SyncReport = { indexed: 0, removed: 0 };
    for (const part of chunk([...new Set(ids)], BATCH)) {
      const report = await this.apply(entity, await entity.byIds(part));
      total.indexed += report.indexed;
      total.removed += report.removed;
    }
    return total;
  }

  /**
   * Copies one entity's changes from the saved position. `onBatch` lets the caller refresh
   * dependants (for example the products of a changed seller).
   */
  private async catchUp<Row extends Timestamped>(
    entity: Entity<Row>,
    onBatch?: (rows: Row[]) => Promise<SyncReport | void>,
  ): Promise<SyncReport> {
    const total: SyncReport = { indexed: 0, removed: 0 };
    let cursor = decode(await this.store.get(cursorKey(entity.index)));
    for (let i = 0; i < MAX_BATCHES_PER_RUN; i += 1) {
      const rows = await entity.changed(cursor, BATCH);
      if (rows.length === 0) break;
      const report = await this.apply(entity, rows);
      const extra = await onBatch?.(rows);
      total.indexed += report.indexed + (extra?.indexed ?? 0);
      total.removed += report.removed + (extra?.removed ?? 0);
      const last = rows[rows.length - 1]!;
      cursor = { at: last.updatedAt, id: last.id };
      await this.store.set(cursorKey(entity.index), encode(cursor));
      if (rows.length < BATCH) break;
    }
    return total;
  }

  async sync(): Promise<SyncReport> {
    await this.ensureReady();
    const db = this.prisma;
    const total: SyncReport = { indexed: 0, removed: 0 };
    const add = (report: SyncReport | void) => {
      if (!report) return;
      total.indexed += report.indexed;
      total.removed += report.removed;
    };

    // Order matters little for correctness (the last write wins), but categories and sellers go
    // first so the dependants they trigger are refreshed from the newest data.
    add(
      await this.catchUp(this.categories, async (rows) => {
        const ids = rows.map((r) => r.id);
        const products = await db.product.findMany({
          where: { OR: [{ categoryId: { in: ids } }, { category: { parentId: { in: ids } } }] },
          select: { id: true },
        });
        const leads = await db.requirement.findMany({
          where: { categoryId: { in: ids } },
          select: { id: true },
        });
        const a = await this.refresh(
          this.products,
          products.map((p) => p.id),
        );
        const b = await this.refresh(
          this.leads,
          leads.map((l) => l.id),
        );
        return { indexed: a.indexed + b.indexed, removed: a.removed + b.removed };
      }),
    );

    add(
      await this.catchUp(this.companies, async (rows) => {
        const products = await db.product.findMany({
          where: { companyId: { in: rows.map((r) => r.id) } },
          select: { id: true },
        });
        return this.refresh(
          this.products,
          products.map((p) => p.id),
        );
      }),
    );

    add(
      await this.catchUp(this.products, async (rows) => {
        // A seller's category list follows their live products.
        return this.refresh(this.companies, [...new Set(rows.map((r) => r.company.id))]);
      }),
    );

    add(await this.catchUp(this.leads));
    return total;
  }

  /**
   * Makes each index hold exactly the rows that should be public: deletes entries whose row is
   * gone or hidden (updates cannot reveal a hard delete) and adds any that are missing.
   */
  async reconcile(): Promise<SyncReport> {
    await this.ensureReady();
    const reports = [
      await this.reconcileEntity(this.categories),
      await this.reconcileEntity(this.companies),
      await this.reconcileEntity(this.products),
      await this.reconcileEntity(this.leads),
    ];
    return {
      indexed: reports.reduce((sum, r) => sum + r.indexed, 0),
      removed: reports.reduce((sum, r) => sum + r.removed, 0),
    };
  }

  private async reconcileEntity<Row extends Timestamped>(entity: Entity<Row>): Promise<SyncReport> {
    const wanted = new Set(await entity.indexableIds());
    const present = new Set<string>();
    for (let offset = 0; ; offset += ID_PAGE) {
      const page = await this.meili.documentIds(entity.index, offset, ID_PAGE);
      page.ids.forEach((id) => present.add(id));
      if (offset + ID_PAGE >= page.total || page.ids.length === 0) break;
    }
    const extra = [...present].filter((id) => !wanted.has(id));
    const missing = [...wanted].filter((id) => !present.has(id));
    for (const part of chunk(extra, BATCH)) await this.meili.deleteDocuments(entity.index, part);
    const report = await this.refresh(entity, missing);
    return { indexed: report.indexed, removed: extra.length };
  }

  /** Empties the indexes, forgets the sync position and copies everything again. */
  async reindex(): Promise<SyncReport> {
    await this.setup();
    for (const index of Object.values(SEARCH_INDEXES)) {
      await this.meili.clear(index);
    }
    await this.store.del(...Object.values(SEARCH_INDEXES).map(cursorKey));
    const total: SyncReport = { indexed: 0, removed: 0 };
    // Each run is bounded; keep going until a run finds nothing new.
    for (let i = 0; i < 1000; i += 1) {
      const report = await this.sync();
      total.indexed += report.indexed;
      total.removed += report.removed;
      if (report.indexed === 0 && report.removed === 0) break;
    }
    return total;
  }
}
