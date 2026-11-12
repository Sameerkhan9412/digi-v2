import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CompanyCard,
  type CompanyListQuery,
  type CompanyProductsQuery,
  type CompanyProfile,
  ERROR_CODES,
  type ProductCard,
} from '@digimart/shared';
import { CompanyStatus, Prisma, ProductStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { maskEmail, maskPhone } from '../common/mask';
import { toImageOrNull } from '../common/media/images';
import { type PageRequest } from '../common/pagination';
import { AnalyticsService } from '../analytics/analytics.service';
import { RedisService } from '../redis/redis.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from '../reviews/reviews.service';
import { planBadge, summarise } from '../search/cards.service';
import { SearchService, type SearchPage } from '../search/search.types';

const profileSelect = {
  id: true,
  slug: true,
  name: true,
  logo: true,
  banner: true,
  about: true,
  city: true,
  state: true,
  country: true,
  pincode: true,
  address: true,
  website: true,
  businessType: true,
  yearEstablished: true,
  employeeCount: true,
  annualTurnover: true,
  gstNumber: true,
  iecCode: true,
  isVerified: true,
  gstVerified: true,
  isExporter: true,
  isPremium: true,
  planTier: true,
  planName: true,
  exportCountries: true,
  responseRate: true,
  createdAt: true,
  contactPerson: true,
  phone: true,
  email: true,
  _count: { select: { products: { where: { status: ProductStatus.ACTIVE } } } },
} satisfies Prisma.CompanySelect;

@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly search: SearchService,
    private readonly reviews: ReviewsService,
    private readonly redis: RedisService,
    private readonly analytics: AnalyticsService,
  ) {}

  /**
   * Counts a company profile view for seller analytics (ADR-0016): once per visitor per
   * 30 minutes, approved companies only, never the owner's own views when we know who they are.
   */
  async recordView(
    slug: string,
    visitor: { ip: string | null; userAgent: string | null; userId?: string },
  ): Promise<void> {
    const company = await this.prisma.company.findFirst({
      where: { slug, status: CompanyStatus.APPROVED },
      select: { id: true, ownerId: true },
    });
    if (!company || (visitor.userId && visitor.userId === company.ownerId)) return;
    const fingerprint = createHash('sha1')
      .update(visitor.userId ?? `${visitor.ip ?? ''}|${visitor.userAgent ?? ''}`)
      .digest('hex')
      .slice(0, 16);
    const fresh = await this.redis.client
      .set(`cv:${company.id}:${fingerprint}`, '1', 'EX', 30 * 60, 'NX')
      .catch(() => 'OK');
    if (fresh !== 'OK') return;
    await this.analytics.track('profileView', { companyId: company.id });
  }

  list(query: CompanyListQuery, page: PageRequest): Promise<SearchPage<CompanyCard>> {
    return this.search.companies({ ...query, page });
  }

  /** Approved company id by slug. Throws COMPANY_NOT_FOUND. */
  async idBySlug(slug: string): Promise<string> {
    const company = await this.prisma.company.findFirst({
      where: { slug, status: CompanyStatus.APPROVED },
      select: { id: true },
    });
    if (!company) throw this.notFound();
    return company.id;
  }

  async profile(slug: string): Promise<CompanyProfile> {
    const company = await this.prisma.company.findFirst({
      where: { slug, status: CompanyStatus.APPROVED },
      select: profileSelect,
    });
    if (!company) throw this.notFound();

    const [rating, facets] = await Promise.all([
      this.reviews.companySummary(company.id),
      this.search.products(
        { companyId: company.id, sort: 'newest', page: { offset: 0, limit: 1, page: 1 } },
        { facets: true },
      ),
    ]);

    return {
      id: company.id,
      slug: company.slug,
      name: company.name,
      logo: toImageOrNull(company.logo, `${company.name} logo`),
      banner: toImageOrNull(company.banner, `${company.name} banner`),
      about: company.about,
      summary: summarise(company.about),
      city: company.city,
      state: company.state,
      country: company.country,
      pincode: company.pincode,
      address: company.address,
      website: company.website,
      businessType: company.businessType,
      yearEstablished: company.yearEstablished,
      employeeCount: company.employeeCount,
      annualTurnover: company.annualTurnover,
      gstNumber: company.gstNumber,
      iecCode: company.iecCode,
      isVerified: company.isVerified,
      gstVerified: company.gstVerified,
      isExporter: company.isExporter,
      isPremium: company.isPremium,
      plan: planBadge(company.planTier, company.planName),
      exportCountries: company.exportCountries,
      productCount: company._count.products,
      memberSince: company.createdAt.getFullYear(),
      responseRate: company.responseRate,
      rating,
      contact: {
        person: company.contactPerson,
        phoneMasked: maskPhone(company.phone),
        emailMasked: maskEmail(company.email),
      },
      categories: facets.facets.categories.map((facet) => ({
        name: facet.label,
        slug: facet.value,
        count: facet.count,
      })),
    };
  }

  async products(
    slug: string,
    query: CompanyProductsQuery,
    page: PageRequest,
  ): Promise<SearchPage<ProductCard>> {
    const companyId = await this.idBySlug(slug);
    return this.search.products({
      companyId,
      category: query.category,
      excludeIds: query.excludeId ? [query.excludeId] : undefined,
      sort: query.sort,
      page,
    });
  }

  /** Cities with the most approved suppliers, for "Explore by city". */
  async topCities(limit = 12): Promise<{ name: string; companyCount: number }[]> {
    const rows = await this.prisma.company.groupBy({
      by: ['city'],
      where: { status: CompanyStatus.APPROVED },
      _count: { _all: true },
      orderBy: { _count: { city: 'desc' } },
      take: limit,
    });
    return rows.map((row) => ({ name: row.city, companyCount: row._count._all }));
  }

  private notFound(): AppException {
    return new AppException(
      ERROR_CODES.COMPANY_NOT_FOUND,
      'Company not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}
