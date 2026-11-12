import { createHash } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  ERROR_CODES,
  type ProductCard,
  type ProductDetail,
  type ProductListQuery,
  type SimilarProducts,
} from '@digimart/shared';
import { CompanyStatus, Prisma, ProductStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { maskEmail, maskPhone } from '../common/mask';
import { toImage, toImageOrNull } from '../common/media/images';
import { type PageRequest } from '../common/pagination';
import { AnalyticsService } from '../analytics/analytics.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ReviewsService } from '../reviews/reviews.service';
import { planBadge, toNumber } from '../search/cards.service';
import { SearchService, type SearchPage } from '../search/search.types';

const VIEW_DEDUPE_SECONDS = 30 * 60;

/** Only products that are live and whose seller is approved are public. */
const publicProduct = (where: Prisma.ProductWhereInput): Prisma.ProductWhereInput => ({
  ...where,
  status: ProductStatus.ACTIVE,
  company: { status: CompanyStatus.APPROVED },
});

const detailSelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  brand: true,
  priceMin: true,
  priceMax: true,
  priceUnit: true,
  moq: true,
  moqUnit: true,
  isService: true,
  views: true,
  publishedAt: true,
  updatedAt: true,
  images: { orderBy: { sortOrder: 'asc' }, select: { url: true, alt: true } },
  specs: { orderBy: { sortOrder: 'asc' }, select: { label: true, value: true } },
  category: { select: { name: true, slug: true, parent: { select: { name: true, slug: true } } } },
  company: {
    select: {
      id: true,
      name: true,
      slug: true,
      city: true,
      state: true,
      logo: true,
      businessType: true,
      isVerified: true,
      gstVerified: true,
      isPremium: true,
      planTier: true,
      planName: true,
      isExporter: true,
      yearEstablished: true,
      responseRate: true,
      createdAt: true,
      contactPerson: true,
      phone: true,
      email: true,
    },
  },
} satisfies Prisma.ProductSelect;

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly search: SearchService,
    private readonly reviews: ReviewsService,
    private readonly analytics: AnalyticsService,
  ) {}

  list(query: ProductListQuery, page: PageRequest): Promise<SearchPage<ProductCard>> {
    return this.search.products({
      q: query.q,
      category: query.category ?? query.categoryId,
      city: query.city,
      state: query.state,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      businessType: query.businessType,
      verified: query.verified,
      exporter: query.exporter,
      sort: query.sort,
      page,
    });
  }

  async detail(slug: string): Promise<ProductDetail> {
    const product = await this.prisma.product.findFirst({
      where: publicProduct({ slug }),
      select: detailSelect,
    });
    if (!product) throw this.notFound();

    const rating = await this.reviews.breakdown(product.id);
    const { company, category } = product;
    const images = product.images.map((image) => toImage(image.url, image.alt ?? product.name));

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      brand: product.brand,
      image: images[0] ?? null,
      images,
      priceMin: toNumber(product.priceMin),
      priceMax: toNumber(product.priceMax),
      priceUnit: product.priceUnit,
      moq: product.moq,
      moqUnit: product.moqUnit,
      isService: product.isService,
      specs: product.specs,
      category: { name: category.name, slug: category.slug },
      breadcrumb: [
        ...(category.parent ? [category.parent] : []),
        { name: category.name, slug: category.slug },
      ],
      company: {
        id: company.id,
        name: company.name,
        slug: company.slug,
        city: company.city,
        state: company.state,
        logo: toImageOrNull(company.logo, `${company.name} logo`),
        businessType: company.businessType,
        isVerified: company.isVerified,
        gstVerified: company.gstVerified,
        isPremium: company.isPremium,
        plan: planBadge(company.planTier, company.planName),
        isExporter: company.isExporter,
        yearEstablished: company.yearEstablished,
        memberSince: company.createdAt.getFullYear(),
        responseRate: company.responseRate,
        contact: {
          person: company.contactPerson,
          phoneMasked: maskPhone(company.phone),
          emailMasked: maskEmail(company.email),
        },
      },
      rating,
      views: product.views,
      publishedAt: product.publishedAt?.toISOString() ?? null,
      updatedAt: product.updatedAt.toISOString(),
    };
  }

  /** Product id + seller, for reviews and other modules. Throws PRODUCT_NOT_FOUND. */
  async findPublic(
    id: string,
  ): Promise<{ id: string; slug: string; companyId: string; categoryId: string }> {
    const product = await this.prisma.product.findFirst({
      where: publicProduct({ id }),
      select: { id: true, slug: true, companyId: true, categoryId: true },
    });
    if (!product) throw this.notFound();
    return product;
  }

  /** Same category (other sellers first, then this seller), plus more from the same seller. */
  async similar(id: string, limit: number): Promise<SimilarProducts> {
    const product = await this.findPublic(id);
    const page = { offset: 0, limit, page: 1 };
    const [otherSellers, fromSameSeller] = await Promise.all([
      this.search.products({
        category: product.categoryId,
        excludeCompanyId: product.companyId,
        sort: 'popular',
        page,
      }),
      this.search.products({
        companyId: product.companyId,
        excludeIds: [product.id],
        sort: 'popular',
        page,
      }),
    ]);
    let similar = otherSellers.items;
    if (similar.length < limit) {
      const sameSellerSameCategory = await this.search.products({
        category: product.categoryId,
        companyId: product.companyId,
        excludeIds: [product.id],
        sort: 'popular',
        page: { ...page, limit: limit - similar.length },
      });
      similar = [...similar, ...sameSellerSameCategory.items];
    }
    return { similar, fromSameSeller: fromSameSeller.items };
  }

  /**
   * Counts a product view at most once per visitor per 30 minutes. Called by a browser beacon
   * (not by server-side rendering, which would see the web server's IP and break caching).
   */
  async recordView(
    id: string,
    visitor: { ip: string | null; userAgent: string | null; userId?: string },
  ): Promise<void> {
    const fingerprint = createHash('sha1')
      .update(visitor.userId ?? `${visitor.ip ?? ''}|${visitor.userAgent ?? ''}`)
      .digest('hex')
      .slice(0, 16);
    const fresh = await this.redis.client
      .set(`pv:${id}:${fingerprint}`, '1', 'EX', VIEW_DEDUPE_SECONDS, 'NX')
      .catch(() => 'OK'); // Redis down: count anyway rather than lose data
    if (fresh !== 'OK') return;
    const product = await this.prisma.product.findFirst({
      where: publicProduct({ id }),
      select: { companyId: true, company: { select: { ownerId: true } } },
    });
    // Sellers looking at their own listing are not views (when we know who they are).
    if (!product || (visitor.userId && visitor.userId === product.company.ownerId)) return;
    await this.prisma.product.update({ where: { id }, data: { views: { increment: 1 } } });
    await this.analytics.track('productView', { companyId: product.companyId, productId: id });
  }

  private notFound(): AppException {
    return new AppException(
      ERROR_CODES.PRODUCT_NOT_FOUND,
      'Product not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}
