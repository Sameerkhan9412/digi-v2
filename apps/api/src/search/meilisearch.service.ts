import { Logger } from '@nestjs/common';
import {
  BUSINESS_TYPE_LABELS,
  type BusinessType,
  type BuyLeadCard,
  type CompanyCard,
  type Facet,
  type ProductCard,
  type SearchFacets,
  type Suggestions,
} from '@digimart/shared';
import {
  buyLeadFilter,
  buyLeadSort,
  companyFilter,
  companySort,
  type MeiliClient,
  type MeiliSearchResult,
  productFilter,
  productSort,
  SEARCH_INDEXES,
} from '@digimart/shared/server';
import { type PrismaService } from '../prisma/prisma.service';
import { type CardsService } from './cards.service';
import { type PostgresSearchService } from './postgres-search.service';
import {
  type BuyLeadSearchParams,
  type CompanySearchParams,
  EMPTY_FACETS,
  type ProductSearchParams,
  SearchService,
  type SearchOptions,
  type SearchPage,
} from './search.types';

/** After a failure, go straight to PostgreSQL for this long instead of waiting on timeouts. */
const COOL_OFF_MS = 30_000;

const FACET_LIMIT = { categories: 12, cities: 10, businessTypes: 12 } as const;

/**
 * Meilisearch implementation of the read model (ADR-0020). It finds ids; cards are still built
 * from PostgreSQL by CardsService, so what the page shows is always the database's truth and
 * a document that is a minute stale can only affect ranking, never content.
 *
 * Meilisearch is an optimisation, not a dependency: if a call fails, the same request is answered
 * by the PostgreSQL search, and further requests skip Meilisearch for a short cool-off.
 */
export class MeilisearchService extends SearchService {
  private readonly logger = new Logger(MeilisearchService.name);
  private downUntil = 0;

  constructor(
    private readonly meili: MeiliClient,
    private readonly fallback: PostgresSearchService,
    private readonly cards: CardsService,
    private readonly prisma: PrismaService,
    private readonly now: () => number = Date.now,
  ) {
    super();
  }

  /** Runs `attempt` against Meilisearch, or `fallback` when it is down or fails. */
  private async guarded<T>(attempt: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    if (this.now() < this.downUntil) return fallback();
    try {
      return await attempt();
    } catch (error) {
      this.downUntil = this.now() + COOL_OFF_MS;
      this.logger.warn(
        `Meilisearch failed, using PostgreSQL for ${COOL_OFF_MS / 1000}s: ${(error as Error).message}`,
      );
      return fallback();
    }
  }

  private async categoryId(slugOrId?: string): Promise<string | null | undefined> {
    if (!slugOrId) return undefined;
    const category = await this.prisma.category.findFirst({
      where: { OR: [{ slug: slugOrId }, { id: slugOrId }], isActive: true },
      select: { id: true },
    });
    return category?.id ?? null;
  }

  private total(result: MeiliSearchResult): number {
    return result.estimatedTotalHits ?? result.totalHits ?? result.hits.length;
  }

  /** Meilisearch facet counts → the API's facet lists, biggest first. */
  private facet(
    distribution: Record<string, number> | undefined,
    limit: number,
    label: (value: string) => string = (value) => value,
  ): Facet {
    return Object.entries(distribution ?? {})
      .map(([value, count]) => ({ value, label: label(value), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, limit);
  }

  private async categoryFacet(distribution: Record<string, number> | undefined): Promise<Facet> {
    const slugs = Object.keys(distribution ?? {});
    if (slugs.length === 0) return [];
    const rows = await this.prisma.category.findMany({
      where: { slug: { in: slugs } },
      select: { slug: true, name: true },
    });
    const names = new Map(rows.map((row) => [row.slug, row.name]));
    return this.facet(distribution, FACET_LIMIT.categories, (slug) => names.get(slug) ?? slug);
  }

  private businessTypeLabel = (value: string) =>
    BUSINESS_TYPE_LABELS[value as BusinessType] ?? value;

  /* ───────────── products ───────────── */

  async products(
    params: ProductSearchParams,
    options: SearchOptions = {},
  ): Promise<SearchPage<ProductCard>> {
    const categoryId = await this.categoryId(params.category);
    if (categoryId === null) return { items: [], total: 0, facets: EMPTY_FACETS };

    return this.guarded(
      async () => {
        const result = await this.meili.search(SEARCH_INDEXES.PRODUCTS, {
          q: params.q ?? '',
          filter: productFilter({ ...params, categoryId: categoryId ?? undefined }),
          sort: productSort(params.sort, Boolean(params.q)),
          facets: options.facets ? ['categorySlug', 'city', 'businessType'] : undefined,
          offset: params.page.offset,
          limit: params.page.limit,
          attributesToRetrieve: ['id'],
        });
        const facets: SearchFacets = options.facets
          ? {
              categories: await this.categoryFacet(result.facetDistribution?.categorySlug),
              cities: this.facet(result.facetDistribution?.city, FACET_LIMIT.cities),
              businessTypes: this.facet(
                result.facetDistribution?.businessType,
                FACET_LIMIT.businessTypes,
                this.businessTypeLabel,
              ),
            }
          : EMPTY_FACETS;
        return {
          items: await this.cards.products(result.hits.map((hit) => hit.id)),
          total: this.total(result),
          facets,
        };
      },
      () => this.fallback.products(params, options),
    );
  }

  featuredForHome(limit: number, now?: Date): Promise<ProductCard[]> {
    // A daily-rotating, per-seller-capped pick: plain SQL does this better than a search engine.
    return this.fallback.featuredForHome(limit, now);
  }

  /* ───────────── companies ───────────── */

  async companies(
    params: CompanySearchParams,
    options: SearchOptions = {},
  ): Promise<SearchPage<CompanyCard>> {
    const categoryId = await this.categoryId(params.category);
    if (categoryId === null) return { items: [], total: 0, facets: EMPTY_FACETS };

    return this.guarded(
      async () => {
        const result = await this.meili.search(SEARCH_INDEXES.COMPANIES, {
          q: params.q ?? '',
          filter: companyFilter({ ...params, categoryId: categoryId ?? undefined }),
          sort: companySort(params.sort, Boolean(params.q)),
          facets: options.facets ? ['city', 'businessType'] : undefined,
          offset: params.page.offset,
          limit: params.page.limit,
          attributesToRetrieve: ['id'],
        });
        const facets: SearchFacets = options.facets
          ? {
              categories: [],
              cities: this.facet(result.facetDistribution?.city, FACET_LIMIT.cities),
              businessTypes: this.facet(
                result.facetDistribution?.businessType,
                FACET_LIMIT.businessTypes,
                this.businessTypeLabel,
              ),
            }
          : EMPTY_FACETS;
        return {
          items: await this.cards.companies(result.hits.map((hit) => hit.id)),
          total: this.total(result),
          facets,
        };
      },
      () => this.fallback.companies(params, options),
    );
  }

  /* ───────────── buy leads ───────────── */

  async buyLeads(
    params: BuyLeadSearchParams,
    options: SearchOptions = {},
  ): Promise<SearchPage<BuyLeadCard>> {
    const categoryId = await this.categoryId(params.category);
    if (categoryId === null) return { items: [], total: 0, facets: EMPTY_FACETS };

    return this.guarded(
      async () => {
        const result = await this.meili.search(SEARCH_INDEXES.BUY_LEADS, {
          q: params.q ?? '',
          filter: buyLeadFilter({ ...params, categoryId: categoryId ?? undefined }),
          sort: buyLeadSort(params.sort, Boolean(params.q)),
          facets: options.facets ? ['categorySlug', 'city'] : undefined,
          offset: params.page.offset,
          limit: params.page.limit,
          attributesToRetrieve: ['id'],
        });
        const facets: SearchFacets = options.facets
          ? {
              categories: await this.categoryFacet(result.facetDistribution?.categorySlug),
              cities: this.facet(result.facetDistribution?.city, FACET_LIMIT.cities),
              businessTypes: [],
            }
          : EMPTY_FACETS;
        return {
          items: await this.cards.buyLeads(result.hits.map((hit) => hit.id)),
          total: this.total(result),
          facets,
        };
      },
      () => this.fallback.buyLeads(params, options),
    );
  }

  /* ───────────── autocomplete ───────────── */

  suggest(q: string): Promise<Suggestions> {
    return this.guarded(
      async () => {
        const [products, categories, companies] = await this.meili.multiSearch<{
          name: string;
          slug: string;
          city?: string;
        }>([
          {
            indexUid: SEARCH_INDEXES.PRODUCTS,
            q,
            limit: 5,
            attributesToRetrieve: ['name', 'slug'],
          },
          {
            indexUid: SEARCH_INDEXES.CATEGORIES,
            q,
            limit: 4,
            attributesToRetrieve: ['name', 'slug'],
          },
          {
            indexUid: SEARCH_INDEXES.COMPANIES,
            q,
            limit: 4,
            attributesToRetrieve: ['name', 'slug', 'city'],
          },
        ]);
        return {
          products: (products?.hits ?? []).map(({ name, slug }) => ({ name, slug })),
          categories: (categories?.hits ?? []).map(({ name, slug }) => ({ name, slug })),
          companies: (companies?.hits ?? []).map(({ name, slug, city }) => ({
            name,
            slug,
            city: city ?? '',
          })),
        };
      },
      () => this.fallback.suggest(q),
    );
  }
}
