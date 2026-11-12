import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  CACHE_KEYS,
  type CmsPage,
  ERROR_CODES,
  type Faq,
  type Home,
  VISIBILITY_RULES,
} from '@digimart/shared';
import { CompanyStatus } from '@prisma/client';
import { CategoriesService } from '../catalog/categories.service';
import { AppException } from '../common/errors/app.exception';
import { toImage, toImageOrNull } from '../common/media/images';
import { CompaniesService } from '../companies/companies.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { SearchService } from '../search/search.types';

export const HOME_CACHE_KEY = CACHE_KEYS.HOME;
const HOME_TTL_SECONDS = 300;
const first = (limit: number) => ({ offset: 0, limit, page: 1 });

/**
 * Homepage content. Owns banners, brands, testimonials, stats and pages; every other block
 * comes from the owning module's service (ADR-0002). Cached for 5 minutes; Phase 2 admin
 * edits call `invalidateHome()`.
 */
@Injectable()
export class CmsService {
  private readonly logger = new Logger(CmsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly categories: CategoriesService,
    private readonly companies: CompaniesService,
    private readonly search: SearchService,
  ) {}

  async home(): Promise<Home> {
    const cached = await this.redis.client.get(HOME_CACHE_KEY).catch(() => null);
    if (cached) return JSON.parse(cached) as Home;

    const [
      banners,
      stats,
      brands,
      testimonials,
      trendingCategories,
      browseCategories,
      featured,
      buyLeads,
      exporters,
      topCities,
    ] = await Promise.all([
      this.prisma.banner.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        take: 6,
        select: {
          id: true,
          title: true,
          subtitle: true,
          image: true,
          mobileImage: true,
          ctaLabel: true,
          ctaHref: true,
        },
      }),
      this.prisma.siteStat.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { key: true, label: true, value: true },
      }),
      this.premiumBrands(24),
      this.prisma.testimonial.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        take: 9,
        select: { id: true, name: true, company: true, role: true, quote: true, avatar: true },
      }),
      this.categories.trending(12),
      this.categories.browse(),
      this.search.featuredForHome(12),
      this.search.buyLeads({ sort: 'newest', page: first(8) }),
      this.search.companies({ exporter: true, verified: true, sort: 'relevance', page: first(8) }),
      this.companies.topCities(12),
    ]);

    const home: Home = {
      banners: banners.map((banner) => ({
        ...banner,
        image: toImage(banner.image, banner.title),
        mobileImage: toImageOrNull(banner.mobileImage, banner.title),
      })),
      stats,
      trendingCategories,
      browseCategories,
      featuredProducts: featured,
      latestBuyLeads: buyLeads.items,
      topExporters: exporters.items,
      brands,
      testimonials,
      topCities,
    };

    await this.redis.client
      .set(HOME_CACHE_KEY, JSON.stringify(home), 'EX', HOME_TTL_SECONDS)
      .catch((error: Error) => this.logger.debug(`home cache write skipped: ${error.message}`));
    return home;
  }

  /**
   * "Our premium brands" (ADR-0015): Platinum sellers with a logo first, linking to their
   * profile, then the admin-curated brand logos, up to `limit`.
   */
  private async premiumBrands(limit: number) {
    const [sellers, curated] = await Promise.all([
      this.prisma.company.findMany({
        where: {
          status: CompanyStatus.APPROVED,
          planTier: { gte: VISIBILITY_RULES.BRANDS_MIN_TIER },
          logo: { not: null },
        },
        orderBy: [{ isVerified: 'desc' }, { name: 'asc' }],
        take: limit,
        select: { id: true, name: true, slug: true, logo: true },
      }),
      this.prisma.brand.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        take: limit,
        select: { id: true, name: true, logo: true, href: true },
      }),
    ]);
    const fromSellers = sellers.map((c) => ({
      id: c.id,
      name: c.name,
      logo: c.logo!,
      href: `/company/${c.slug}`,
    }));
    const names = new Set(fromSellers.map((b) => b.name.toLowerCase()));
    return [...fromSellers, ...curated.filter((b) => !names.has(b.name.toLowerCase()))].slice(
      0,
      limit,
    );
  }

  async invalidateHome(): Promise<void> {
    await this.redis.client.del(HOME_CACHE_KEY).catch(() => undefined);
  }

  /** Active help-centre questions, grouped by audience order then sortOrder. */
  async faqs(): Promise<Faq[]> {
    return this.prisma.faqItem.findMany({
      where: { isActive: true },
      orderBy: [{ audience: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      take: 500,
      select: { id: true, audience: true, question: true, answer: true },
    });
  }

  async page(slug: string): Promise<CmsPage> {
    const page = await this.prisma.cmsPage.findFirst({
      where: { slug, isPublished: true },
      select: { slug: true, title: true, body: true, metaDescription: true, updatedAt: true },
    });
    if (!page)
      throw new AppException(ERROR_CODES.PAGE_NOT_FOUND, 'Page not found.', HttpStatus.NOT_FOUND);
    return { ...page, updatedAt: page.updatedAt.toISOString() };
  }
}
