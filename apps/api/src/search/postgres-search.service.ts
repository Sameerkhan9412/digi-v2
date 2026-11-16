import { Injectable } from '@nestjs/common';
import {
  BUSINESS_TYPE_LABELS,
  type BusinessType,
  type BuyLeadCard,
  type CompanyCard,
  type Facet,
  PLAN_TIERS,
  type ProductCard,
  type SearchFacets,
  type Suggestions,
  VISIBILITY_RULES,
} from '@digimart/shared';
import { expandQuery } from '@digimart/shared/server';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CardsService } from './cards.service';
import {
  type BuyLeadSearchParams,
  type CompanySearchParams,
  EMPTY_FACETS,
  type ProductSearchParams,
  SearchService,
  type SearchOptions,
  type SearchPage,
} from './search.types';

const sql = Prisma.sql;

/** Exact, case-insensitive match; LIKE wildcards in user input are escaped. */
export function ilikeExact(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function ilikeContains(value: string): string {
  return `%${ilikeExact(value)}%`;
}

const and = (conditions: Prisma.Sql[]) => Prisma.join(conditions, ' AND ');

/**
 * Relevance multiplier by the seller's plan tier (ADR-0015): Gold ×1.3, Platinum ×1.5. Applied
 * to the text rank, so a clearly better match still wins; it decides near-ties.
 */
export const tierBoost = (column: Prisma.Sql) =>
  sql`(CASE WHEN ${column} >= ${PLAN_TIERS.PLATINUM} THEN ${VISIBILITY_RULES.SEARCH_BOOST[3]}::float8 WHEN ${column} >= ${PLAN_TIERS.GOLD} THEN ${VISIBILITY_RULES.SEARCH_BOOST[2]}::float8 ELSE 1::float8 END)`;

/** Category id plus its direct children (the tree is two levels deep). */
const categoryTree = (categoryId: string) =>
  sql`(SELECT id FROM "Category" WHERE id = ${categoryId} OR "parentId" = ${categoryId})`;

// A query that is a known synonym ("kali mirch") also matches its English listing term.
const tsQuery = (q: string) => sql`websearch_to_tsquery('english', ${expandQuery(q)})`;

interface IdRow {
  id: string;
  total: number;
}

/**
 * PostgreSQL implementation (ADR-0008):
 * - full-text: weighted `searchVector` columns (trigger-maintained) with `websearch_to_tsquery`
 *   (quotes, OR, -exclusions), ranked with ts_rank_cd;
 * - typo tolerance: pg_trgm word similarity (`q <% name`, best-matching word span, GIN-indexed),
 *   blended into the rank;
 * - filters are SQL predicates; ids are paged here, then hydrated by CardsService.
 */
@Injectable()
export class PostgresSearchService extends SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cards: CardsService,
  ) {
    super();
  }

  /** Resolves a category slug (or id) to an id; null when unknown. */
  private async categoryId(slugOrId?: string): Promise<string | null | undefined> {
    if (!slugOrId) return undefined;
    const category = await this.prisma.category.findFirst({
      where: { OR: [{ slug: slugOrId }, { id: slugOrId }], isActive: true },
      select: { id: true },
    });
    return category?.id ?? null;
  }

  private async pageOfIds(
    from: Prisma.Sql,
    where: Prisma.Sql,
    orderBy: Prisma.Sql,
    params: { page: { limit: number; offset: number } },
  ) {
    const rows = await this.prisma.$queryRaw<IdRow[]>(
      sql`SELECT x.id, count(*) OVER()::int AS total FROM ${from} WHERE ${where} ORDER BY ${orderBy} LIMIT ${params.page.limit} OFFSET ${params.page.offset}`,
    );
    let total = rows[0]?.total ?? 0;
    if (rows.length === 0 && params.page.offset > 0) {
      const [count] = await this.prisma.$queryRaw<{ total: number }[]>(
        sql`SELECT count(*)::int AS total FROM ${from} WHERE ${where}`,
      );
      total = count?.total ?? 0;
    }
    return { ids: rows.map((row) => row.id), total: Number(total) };
  }

  private async facet(
    from: Prisma.Sql,
    where: Prisma.Sql,
    valueExpr: Prisma.Sql,
    labelExpr: Prisma.Sql,
    extraJoin: Prisma.Sql = Prisma.empty,
    limit = 12,
  ): Promise<Facet> {
    const rows = await this.prisma.$queryRaw<Facet>(
      sql`SELECT ${valueExpr} AS value, ${labelExpr} AS label, count(*)::int AS count FROM ${from} ${extraJoin} WHERE ${where} GROUP BY 1, 2 ORDER BY 3 DESC, 2 ASC LIMIT ${limit}`,
    );
    return rows.map((row) => ({ value: row.value, label: row.label, count: Number(row.count) }));
  }

  /* ───────────── products ───────────── */

  async products(
    params: ProductSearchParams,
    options: SearchOptions = {},
  ): Promise<SearchPage<ProductCard>> {
    const categoryId = await this.categoryId(params.category);
    if (categoryId === null) return { items: [], total: 0, facets: EMPTY_FACETS };

    const conditions: Prisma.Sql[] = [
      sql`x.status = 'ACTIVE'::"ProductStatus"`,
      sql`c.status = 'APPROVED'::"CompanyStatus"`,
    ];
    if (params.q)
      conditions.push(sql`(x."searchVector" @@ ${tsQuery(params.q)} OR ${params.q} <% x.name)`);
    if (categoryId) conditions.push(sql`x."categoryId" IN ${categoryTree(categoryId)}`);
    if (params.city) conditions.push(sql`c.city ILIKE ${ilikeExact(params.city)}`);
    if (params.state) conditions.push(sql`c.state ILIKE ${ilikeExact(params.state)}`);
    if (params.priceMin !== undefined)
      conditions.push(sql`COALESCE(x."priceMax", x."priceMin") >= ${params.priceMin}::numeric`);
    if (params.priceMax !== undefined)
      conditions.push(sql`COALESCE(x."priceMin", x."priceMax") <= ${params.priceMax}::numeric`);
    if (params.businessType)
      conditions.push(sql`c."businessType" = ${params.businessType}::"BusinessType"`);
    if (params.verified) conditions.push(sql`c."isVerified" = true`);
    if (params.exporter) conditions.push(sql`c."isExporter" = true`);
    if (params.companyId) conditions.push(sql`x."companyId" = ${params.companyId}`);
    if (params.excludeCompanyId) conditions.push(sql`x."companyId" <> ${params.excludeCompanyId}`);
    if (params.excludeIds?.length)
      conditions.push(sql`x.id NOT IN (${Prisma.join(params.excludeIds)})`);
    if (params.featured) conditions.push(sql`x."isFeatured" = true`);

    const from = sql`"Product" x JOIN "Company" c ON c.id = x."companyId"`;
    const where = and(conditions);
    const rank = params.q
      ? sql`((ts_rank_cd(x."searchVector", ${tsQuery(params.q)}) + word_similarity(${params.q}, x.name)) * ${tierBoost(sql`c."planTier"`)})`
      : null;

    const orderBy = {
      relevance: rank
        ? sql`${rank} DESC, c."planTier" DESC, x.views DESC, x.id`
        : sql`x."isFeatured" DESC, (c."planTier" >= ${PLAN_TIERS.GOLD}) DESC, c."planTier" DESC, x."publishedAt" DESC NULLS LAST, x.id`,
      newest: sql`x."publishedAt" DESC NULLS LAST, x.id`,
      price_asc: sql`x."priceMin" ASC NULLS LAST, x.id`,
      price_desc: sql`COALESCE(x."priceMax", x."priceMin") DESC NULLS LAST, x.id`,
      popular: sql`x.views DESC, x.id`,
    }[params.sort];

    const [{ ids, total }, facets] = await Promise.all([
      this.pageOfIds(from, where, orderBy, params),
      options.facets ? this.productFacets(from, where) : Promise.resolve(EMPTY_FACETS),
    ]);
    return { items: await this.cards.products(ids), total, facets };
  }

  private async productFacets(from: Prisma.Sql, where: Prisma.Sql): Promise<SearchFacets> {
    const [categories, cities, businessTypes] = await Promise.all([
      this.facet(
        from,
        where,
        sql`cat.slug`,
        sql`cat.name`,
        sql`JOIN "Category" cat ON cat.id = x."categoryId"`,
      ),
      this.facet(from, where, sql`c.city`, sql`c.city`, Prisma.empty, 10),
      this.facet(from, where, sql`c."businessType"::text`, sql`c."businessType"::text`),
    ]);
    return { categories, cities, businessTypes: labelBusinessTypes(businessTypes) };
  }

  async featuredForHome(limit: number, now = new Date()): Promise<ProductCard[]> {
    const day = now.toISOString().slice(0, 10);
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(sql`
      SELECT id FROM (
        SELECT x.id, x."isFeatured", c."planTier",
          row_number() OVER (
            PARTITION BY c.id ORDER BY x."isFeatured" DESC, x.views DESC, x.id
          ) AS per_seller
        FROM "Product" x JOIN "Company" c ON c.id = x."companyId"
        WHERE x.status = 'ACTIVE'::"ProductStatus" AND c.status = 'APPROVED'::"CompanyStatus"
          AND (x."isFeatured" = true OR c."planTier" >= ${VISIBILITY_RULES.FEATURED_MIN_TIER})
      ) eligible
      WHERE per_seller <= ${VISIBILITY_RULES.FEATURED_PER_SELLER}
      ORDER BY "isFeatured" DESC, "planTier" DESC, md5(id || ${day}), id
      LIMIT ${limit}`);
    return this.cards.products(rows.map((row) => row.id));
  }

  /* ───────────── companies ───────────── */

  async companies(
    params: CompanySearchParams,
    options: SearchOptions = {},
  ): Promise<SearchPage<CompanyCard>> {
    const categoryId = await this.categoryId(params.category);
    if (categoryId === null) return { items: [], total: 0, facets: EMPTY_FACETS };

    const conditions: Prisma.Sql[] = [sql`x.status = 'APPROVED'::"CompanyStatus"`];
    if (params.q)
      conditions.push(sql`(x."searchVector" @@ ${tsQuery(params.q)} OR ${params.q} <% x.name)`);
    if (categoryId) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM "Product" p WHERE p."companyId" = x.id AND p.status = 'ACTIVE'::"ProductStatus" AND p."categoryId" IN ${categoryTree(categoryId)})`,
      );
    }
    if (params.city) conditions.push(sql`x.city ILIKE ${ilikeExact(params.city)}`);
    if (params.state) conditions.push(sql`x.state ILIKE ${ilikeExact(params.state)}`);
    if (params.businessType)
      conditions.push(sql`x."businessType" = ${params.businessType}::"BusinessType"`);
    if (params.verified) conditions.push(sql`x."isVerified" = true`);
    if (params.exporter) conditions.push(sql`x."isExporter" = true`);
    if (params.exportCountry) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM unnest(x."exportCountries") ec WHERE ec ILIKE ${ilikeExact(params.exportCountry)})`,
      );
    }

    const from = sql`"Company" x`;
    const where = and(conditions);
    const rank = params.q
      ? sql`((ts_rank_cd(x."searchVector", ${tsQuery(params.q)}) + word_similarity(${params.q}, x.name)) * ${tierBoost(sql`x."planTier"`)})`
      : null;
    const orderBy = {
      relevance: rank
        ? sql`${rank} DESC, x."planTier" DESC, x."isVerified" DESC, x.id`
        : sql`(x."planTier" >= ${PLAN_TIERS.GOLD}) DESC, x."planTier" DESC, x."isVerified" DESC, x."responseRate" DESC NULLS LAST, x."createdAt" DESC, x.id`,
      newest: sql`x."createdAt" DESC, x.id`,
      name: sql`x.name ASC, x.id`,
    }[params.sort];

    const [{ ids, total }, facets] = await Promise.all([
      this.pageOfIds(from, where, orderBy, params),
      options.facets ? this.companyFacets(from, where) : Promise.resolve(EMPTY_FACETS),
    ]);
    return { items: await this.cards.companies(ids), total, facets };
  }

  private async companyFacets(from: Prisma.Sql, where: Prisma.Sql): Promise<SearchFacets> {
    const [cities, businessTypes] = await Promise.all([
      this.facet(from, where, sql`x.city`, sql`x.city`, Prisma.empty, 10),
      this.facet(from, where, sql`x."businessType"::text`, sql`x."businessType"::text`),
    ]);
    return { categories: [], cities, businessTypes: labelBusinessTypes(businessTypes) };
  }

  /* ───────────── buy leads ───────────── */

  async buyLeads(
    params: BuyLeadSearchParams,
    options: SearchOptions = {},
  ): Promise<SearchPage<BuyLeadCard>> {
    const categoryId = await this.categoryId(params.category);
    if (categoryId === null) return { items: [], total: 0, facets: EMPTY_FACETS };

    const conditions: Prisma.Sql[] = [sql`x.status = 'OPEN'::"RequirementStatus"`];
    if (params.q)
      conditions.push(sql`(x."searchVector" @@ ${tsQuery(params.q)} OR ${params.q} <% x.title)`);
    if (categoryId) conditions.push(sql`x."categoryId" IN ${categoryTree(categoryId)}`);
    if (params.city) conditions.push(sql`x.city ILIKE ${ilikeExact(params.city)}`);
    if (params.state) conditions.push(sql`x.state ILIKE ${ilikeExact(params.state)}`);

    const from = sql`"Requirement" x`;
    const where = and(conditions);
    const orderBy =
      params.sort === 'relevance' && params.q
        ? sql`(ts_rank_cd(x."searchVector", ${tsQuery(params.q)}) + word_similarity(${params.q}, x.title)) DESC, x."createdAt" DESC, x.id`
        : sql`x."createdAt" DESC, x.id`;

    const [{ ids, total }, facets] = await Promise.all([
      this.pageOfIds(from, where, orderBy, params),
      options.facets ? this.buyLeadFacets(from, where) : Promise.resolve(EMPTY_FACETS),
    ]);
    return { items: await this.cards.buyLeads(ids), total, facets };
  }

  private async buyLeadFacets(from: Prisma.Sql, where: Prisma.Sql): Promise<SearchFacets> {
    const [categories, cities] = await Promise.all([
      this.facet(
        from,
        where,
        sql`cat.slug`,
        sql`cat.name`,
        sql`JOIN "Category" cat ON cat.id = x."categoryId"`,
      ),
      this.facet(
        from,
        sql`${where} AND x.city IS NOT NULL`,
        sql`x.city`,
        sql`x.city`,
        Prisma.empty,
        10,
      ),
    ]);
    return { categories, cities, businessTypes: [] };
  }

  /* ───────────── autocomplete ───────────── */

  async suggest(q: string): Promise<Suggestions> {
    const like = ilikeContains(q);
    const [products, categories, companies] = await Promise.all([
      this.prisma.$queryRaw<{ name: string; slug: string }[]>(
        sql`SELECT x.name, x.slug FROM "Product" x JOIN "Company" c ON c.id = x."companyId"
            WHERE x.status = 'ACTIVE'::"ProductStatus" AND c.status = 'APPROVED'::"CompanyStatus"
              AND (x.name ILIKE ${like} OR ${q} <% x.name)
            ORDER BY word_similarity(${q}, x.name) DESC, x.views DESC LIMIT 5`,
      ),
      this.prisma.$queryRaw<{ name: string; slug: string }[]>(
        sql`SELECT name, slug FROM "Category" WHERE "isActive" = true AND (name ILIKE ${like} OR ${q} <% name)
            ORDER BY word_similarity(${q}, name) DESC LIMIT 4`,
      ),
      this.prisma.$queryRaw<{ name: string; slug: string; city: string }[]>(
        sql`SELECT name, slug, city FROM "Company" WHERE status = 'APPROVED'::"CompanyStatus" AND (name ILIKE ${like} OR ${q} <% name)
            ORDER BY word_similarity(${q}, name) DESC LIMIT 4`,
      ),
    ]);
    return { products, categories, companies };
  }
}

function labelBusinessTypes(facet: Facet): Facet {
  return facet.map((row) => ({
    ...row,
    label: BUSINESS_TYPE_LABELS[row.value as BusinessType] ?? row.value,
  }));
}
