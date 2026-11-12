import { Injectable, Logger } from '@nestjs/common';
import { fillSeries, istDay, lastDays, type SellerAnalytics, sumSeries } from '@digimart/shared';
import { Prisma } from '@prisma/client';
import { toImageOrNull } from '../common/media/images';
import { PrismaService } from '../prisma/prisma.service';

export type AnalyticsEvent = 'productView' | 'profileView' | 'contactReveal' | 'enquiry';

/** Company counter column per event (a fixed allow-list: never user input). */
const COMPANY_COLUMN: Record<AnalyticsEvent, string> = {
  productView: 'productViews',
  profileView: 'profileViews',
  contactReveal: 'contactReveals',
  enquiry: 'enquiries',
};
/** Product counter column per event, where the event concerns a product. */
const PRODUCT_COLUMN: Partial<Record<AnalyticsEvent, string>> = {
  productView: 'views',
  enquiry: 'enquiries',
};

/**
 * Seller analytics (ADR-0016): per-day counters, incremented with one atomic upsert per event
 * and per table. Tracking never fails or slows the action it records: errors are logged and
 * swallowed.
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async track(
    event: AnalyticsEvent,
    ids: { companyId: string; productId?: string | null },
    at = new Date(),
  ): Promise<void> {
    const day = istDay(at);
    try {
      const companyColumn = Prisma.raw(`"${COMPANY_COLUMN[event]}"`);
      await this.prisma.$executeRaw`
        INSERT INTO "CompanyDailyStat" ("id", "companyId", "day", ${companyColumn}, "createdAt", "updatedAt")
        VALUES (gen_random_uuid()::text, ${ids.companyId}, ${day}::date, 1, now(), now())
        ON CONFLICT ("companyId", "day") DO UPDATE
          SET ${companyColumn} = "CompanyDailyStat".${companyColumn} + 1, "updatedAt" = now()`;
      const productColumnName = PRODUCT_COLUMN[event];
      if (ids.productId && productColumnName) {
        const productColumn = Prisma.raw(`"${productColumnName}"`);
        await this.prisma.$executeRaw`
          INSERT INTO "ProductDailyStat" ("id", "productId", "companyId", "day", ${productColumn}, "createdAt", "updatedAt")
          VALUES (gen_random_uuid()::text, ${ids.productId}, ${ids.companyId}, ${day}::date, 1, now(), now())
          ON CONFLICT ("productId", "day") DO UPDATE
            SET ${productColumn} = "ProductDailyStat".${productColumn} + 1, "updatedAt" = now()`;
      }
    } catch (error) {
      this.logger.warn({ event, ...ids, err: (error as Error).message }, 'Analytics not recorded');
    }
  }

  async sellerAnalytics(
    companyId: string,
    days: number,
    now = new Date(),
  ): Promise<SellerAnalytics> {
    const range = lastDays(days * 2, now);
    const previousDays = range.slice(0, days);
    const currentDays = range.slice(days);
    const from = new Date(`${range[0]}T00:00:00Z`);
    const currentFrom = new Date(`${currentDays[0]}T00:00:00Z`);
    const to = new Date(`${currentDays[currentDays.length - 1]}T00:00:00Z`);

    const [rows, top, matched, company] = await Promise.all([
      this.prisma.companyDailyStat.findMany({
        where: { companyId, day: { gte: from, lte: to } },
        select: {
          day: true,
          productViews: true,
          profileViews: true,
          contactReveals: true,
          enquiries: true,
        },
      }),
      this.prisma.productDailyStat.groupBy({
        by: ['productId'],
        where: { companyId, day: { gte: currentFrom, lte: to } },
        _sum: { views: true, enquiries: true },
        orderBy: [{ _sum: { views: 'desc' } }, { _sum: { enquiries: 'desc' } }],
        take: 10,
      }),
      this.prisma.leadMatch.count({
        where: {
          companyId,
          createdAt: { gte: new Date(currentFrom.getTime() - 5.5 * 3600 * 1000) },
        },
      }),
      this.prisma.company.findUniqueOrThrow({
        where: { id: companyId },
        select: { responseRate: true },
      }),
    ]);

    const points = rows.map(({ day, ...counts }) => ({
      date: day.toISOString().slice(0, 10),
      ...counts,
    }));
    const series = fillSeries(currentDays, points);
    const previous = sumSeries(fillSeries(previousDays, points));

    const products = top.length
      ? await this.prisma.product.findMany({
          where: { id: { in: top.map((t) => t.productId) } },
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } },
          },
        })
      : [];
    const byId = new Map(products.map((p) => [p.id, p]));

    return {
      days,
      from: currentDays[0]!,
      to: currentDays[currentDays.length - 1]!,
      totals: sumSeries(series),
      previous,
      series,
      topProducts: top
        .map((t) => {
          const product = byId.get(t.productId);
          if (!product) return null;
          const image = product.images[0];
          return {
            id: product.id,
            name: product.name,
            slug: product.slug,
            status: product.status,
            image: image ? toImageOrNull(image.url, image.alt ?? product.name) : null,
            views: t._sum.views ?? 0,
            enquiries: t._sum.enquiries ?? 0,
          };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null),
      matchedLeads: matched,
      responseRate: company.responseRate,
    };
  }
}
