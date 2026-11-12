import { Injectable } from '@nestjs/common';
import {
  type BuyLeadCard,
  type CompanyCard,
  type ProductCard,
  type RatingSummary,
} from '@digimart/shared';
import { Prisma, ProductStatus } from '@prisma/client';
import { toImageOrNull } from '../common/media/images';
import { PrismaService } from '../prisma/prisma.service';

const productCardSelect = {
  id: true,
  slug: true,
  name: true,
  priceMin: true,
  priceMax: true,
  priceUnit: true,
  moq: true,
  moqUnit: true,
  isService: true,
  images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } },
  category: { select: { name: true, slug: true } },
  company: {
    select: {
      id: true,
      name: true,
      slug: true,
      city: true,
      state: true,
      isVerified: true,
      isPremium: true,
      isExporter: true,
      planTier: true,
      planName: true,
    },
  },
} satisfies Prisma.ProductSelect;

const companyCardSelect = {
  id: true,
  slug: true,
  name: true,
  logo: true,
  city: true,
  state: true,
  businessType: true,
  yearEstablished: true,
  isVerified: true,
  gstVerified: true,
  isExporter: true,
  isPremium: true,
  planTier: true,
  planName: true,
  exportCountries: true,
  about: true,
  _count: { select: { products: { where: { status: ProductStatus.ACTIVE } } } },
} satisfies Prisma.CompanySelect;

const buyLeadSelect = {
  id: true,
  title: true,
  description: true,
  quantity: true,
  unit: true,
  budget: true,
  city: true,
  state: true,
  country: true,
  timeline: true,
  createdAt: true,
  category: { select: { name: true, slug: true } },
} satisfies Prisma.RequirementSelect;

/** Card badge for a paid plan (ADR-0015); null on the free plan. */
export function planBadge(
  tier: number,
  name: string | null,
): { tier: number; name: string } | null {
  return tier > 0 && name ? { tier, name } : null;
}

export const toNumber = (value: Prisma.Decimal | null): number | null =>
  value === null ? null : value.toNumber();

export function summarise(text: string | null, max = 160): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

function inOrder<T extends { id: string }>(ids: string[], rows: T[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is T => row !== undefined);
}

/**
 * Turns ids from a search query into the card payloads shared by lists, search, the
 * homepage and similar-products. Selects only the fields the cards return.
 */
@Injectable()
export class CardsService {
  constructor(private readonly prisma: PrismaService) {}

  async ratings(productIds: string[]): Promise<Map<string, RatingSummary>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.prisma.review.groupBy({
      by: ['productId'],
      where: { productId: { in: productIds }, isHidden: false },
      _avg: { rating: true },
      _count: { _all: true },
    });
    return new Map(
      rows.map((row) => [
        row.productId,
        { average: Math.round((row._avg.rating ?? 0) * 10) / 10, count: row._count._all },
      ]),
    );
  }

  async products(ids: string[]): Promise<ProductCard[]> {
    if (ids.length === 0) return [];
    const [rows, ratings] = await Promise.all([
      this.prisma.product.findMany({ where: { id: { in: ids } }, select: productCardSelect }),
      this.ratings(ids),
    ]);
    return inOrder(ids, rows).map((p) => {
      const first = p.images[0];
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        image: first ? toImageOrNull(first.url, first.alt ?? p.name) : null,
        priceMin: toNumber(p.priceMin),
        priceMax: toNumber(p.priceMax),
        priceUnit: p.priceUnit,
        moq: p.moq,
        moqUnit: p.moqUnit,
        isService: p.isService,
        category: p.category,
        company: (({ planTier, planName, ...company }) => ({
          ...company,
          plan: planBadge(planTier, planName),
        }))(p.company),
        rating: ratings.get(p.id) ?? { average: 0, count: 0 },
      };
    });
  }

  async companies(ids: string[]): Promise<CompanyCard[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.company.findMany({
      where: { id: { in: ids } },
      select: companyCardSelect,
    });
    return inOrder(ids, rows).map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      logo: toImageOrNull(c.logo, `${c.name} logo`),
      city: c.city,
      state: c.state,
      businessType: c.businessType,
      yearEstablished: c.yearEstablished,
      isVerified: c.isVerified,
      gstVerified: c.gstVerified,
      isExporter: c.isExporter,
      isPremium: c.isPremium,
      plan: planBadge(c.planTier, c.planName),
      exportCountries: c.exportCountries.slice(0, 5),
      productCount: c._count.products,
      summary: summarise(c.about),
    }));
  }

  async buyLeads(ids: string[]): Promise<BuyLeadCard[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.requirement.findMany({
      where: { id: { in: ids } },
      select: buyLeadSelect,
    });
    return inOrder(ids, rows).map((r) => ({
      id: r.id,
      title: r.title,
      summary: summarise(r.description),
      quantity: r.quantity,
      unit: r.unit,
      budget: toNumber(r.budget),
      city: r.city,
      state: r.state,
      country: r.country,
      timeline: r.timeline,
      category: r.category,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
