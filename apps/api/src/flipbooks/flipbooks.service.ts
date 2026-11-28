import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DEFAULT_FLIPBOOK_CONFIG,
  ERROR_CODES,
  type FlipbookBlocker,
  type FlipbookPage,
  type FlipbookProduct,
  FLIPBOOK_RULES,
  formatPriceRange,
  parseStoredConfig,
  parseStoredPages,
  type PublicFlipbook,
  type SellerFlipbook,
} from '@digimart/shared';
import { type z } from 'zod';
import { type updateFlipbookSchema } from '@digimart/shared';
import { CompanyStatus, FlipbookStatus, Prisma, ProductStatus } from '@prisma/client';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { toImageOrNull } from '../common/media/images';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';

const companySelect = {
  id: true,
  slug: true,
  name: true,
  logo: true,
  banner: true,
  about: true,
  city: true,
  state: true,
  status: true,
  isVerified: true,
  planTier: true,
  planName: true,
} as const;
type CompanyRow = Prisma.CompanyGetPayload<{ select: typeof companySelect }>;

const productSelect = {
  id: true,
  slug: true,
  name: true,
  brand: true,
  priceMin: true,
  priceMax: true,
  priceUnit: true,
  images: { select: { url: true, alt: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
} as const;
type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

const BLOCKER_MESSAGES: Record<FlipbookBlocker, string> = {
  COMPANY_NOT_APPROVED: 'Your company profile must be approved before your flipbook can go live.',
  PLAN_REQUIRED: 'Flipbooks need an Export Package or above. Upgrade your plan to publish.',
  NO_PAGES: 'Add at least one page first.',
};

type UpdateFlipbook = z.output<typeof updateFlipbookSchema>;

const cuid = () => `p${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

/**
 * Exporter flipbooks (ADR-0026): one animated catalogue per company, built from the catalogue,
 * a PDF or the exporter's own images. The seller edits a draft; visitors see published
 * flipbooks of approved companies on an Export Package or above.
 */
@Injectable()
export class FlipbooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /* ───────────── seller ───────────── */

  async get(user: AuthUser): Promise<SellerFlipbook> {
    const company = await this.company(user);
    const [row, products] = await Promise.all([
      this.prisma.flipbook.findUnique({ where: { companyId: company.id } }),
      this.prisma.product.findMany({
        where: { companyId: company.id, status: ProductStatus.ACTIVE },
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        take: 200,
        select: productSelect,
      }),
    ]);
    const pages = row ? parseStoredPages(row.pages) : this.buildPages(company, products);
    return this.view(company, row, pages, products);
  }

  /** A fresh, auto-built set of pages (not saved): cover, about, product pages, contact. */
  async autoPages(user: AuthUser): Promise<FlipbookPage[]> {
    const company = await this.company(user);
    const products = await this.prisma.product.findMany({
      where: { companyId: company.id, status: ProductStatus.ACTIVE },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      select: productSelect,
    });
    return this.buildPages(company, products);
  }

  async save(user: AuthUser, parsed: UpdateFlipbook): Promise<SellerFlipbook> {
    const company = await this.company(user);
    this.requirePlan(company);

    const existing = await this.prisma.flipbook.findUnique({ where: { companyId: company.id } });
    const known = new Set<string>(
      existing ? parseStoredPages(existing.pages).flatMap((p) => this.imageUrls(p)) : [],
    );
    const knownAudio = parseStoredConfig(existing?.config).musicFile?.url;

    for (const page of parsed.pages) {
      for (const url of this.imageUrls(page)) {
        const image = this.imageOf(page, url);
        if (image && !known.has(image.url) && !this.media.isOwnedUpload(user, image)) {
          throw this.invalid('pages', 'One of the images is not one of your uploads.');
        }
      }
    }
    const welcomeAudio = parsed.config.welcome.audio;
    const knownWelcome = parseStoredConfig(existing?.config).welcome.audio?.url;
    if (
      welcomeAudio &&
      welcomeAudio.url !== knownWelcome &&
      !this.media.isOwnedUpload(user, welcomeAudio)
    ) {
      throw this.invalid(
        'config.welcome.audio',
        'The welcome recording is not one of your uploads.',
      );
    }
    const music = parsed.config.musicFile;
    if (music && music.url !== knownAudio && !this.media.isOwnedUpload(user, music)) {
      throw this.invalid('config.musicFile', 'The music file is not one of your uploads.');
    }

    const ids = new Set(parsed.pages.flatMap((p) => (p.type === 'products' ? p.productIds : [])));
    if (ids.size > 0) {
      const owned = await this.prisma.product.count({
        where: { id: { in: [...ids] }, companyId: company.id },
      });
      if (owned !== ids.size) {
        throw this.invalid('pages', 'A product on one of the pages is not in your catalogue.');
      }
    }

    const data = {
      title: parsed.title,
      pages: parsed.pages as unknown as Prisma.InputJsonValue,
      config: parsed.config as unknown as Prisma.InputJsonValue,
    };
    const row = await this.prisma.flipbook.upsert({
      where: { companyId: company.id },
      create: { companyId: company.id, ...data },
      update: data,
    });
    return this.get(user).then((view) => ({ ...view, status: row.status }));
  }

  async publish(user: AuthUser): Promise<SellerFlipbook> {
    const company = await this.company(user);
    const row = await this.prisma.flipbook.findUnique({ where: { companyId: company.id } });
    const [first] = this.blockers(company, row ? parseStoredPages(row.pages).length : 0);
    if (first) {
      throw new AppException(
        ERROR_CODES.FLIPBOOK_CANNOT_PUBLISH,
        BLOCKER_MESSAGES[first],
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.flipbook.update({
      where: { companyId: company.id },
      data: { status: FlipbookStatus.PUBLISHED, publishedAt: new Date() },
    });
    return this.get(user);
  }

  async unpublish(user: AuthUser): Promise<SellerFlipbook> {
    const company = await this.company(user);
    await this.prisma.flipbook.updateMany({
      where: { companyId: company.id },
      data: { status: FlipbookStatus.DRAFT },
    });
    return this.get(user);
  }

  /* ───────────── public ───────────── */

  async getPublic(slug: string): Promise<PublicFlipbook> {
    const row = await this.prisma.flipbook.findFirst({
      where: {
        status: FlipbookStatus.PUBLISHED,
        company: {
          slug,
          status: CompanyStatus.APPROVED,
          planTier: { gte: FLIPBOOK_RULES.MIN_TIER },
        },
      },
      include: { company: { select: companySelect } },
    });
    if (!row) {
      throw new AppException(
        ERROR_CODES.FLIPBOOK_NOT_FOUND,
        'This flipbook is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    const pages = parseStoredPages(row.pages);
    const ids = [...new Set(pages.flatMap((p) => (p.type === 'products' ? p.productIds : [])))];
    const products = ids.length
      ? await this.prisma.product.findMany({
          where: { id: { in: ids }, companyId: row.companyId, status: ProductStatus.ACTIVE },
          select: productSelect,
        })
      : [];
    const live = new Set(products.map((p) => p.id));
    return {
      title: row.title,
      config: parseStoredConfig(row.config),
      // Product pages keep only products that are still live.
      pages: pages
        .map((page) =>
          page.type === 'products'
            ? { ...page, productIds: page.productIds.filter((id) => live.has(id)) }
            : page,
        )
        .filter((page) => page.type !== 'products' || page.productIds.length > 0),
      company: {
        name: row.company.name,
        slug: row.company.slug,
        logo: row.company.logo,
        city: row.company.city,
        state: row.company.state,
        isVerified: row.company.isVerified,
      },
      products: products.map((p) => this.productView(p)),
    };
  }

  /* ───────────── helpers ───────────── */

  private buildPages(company: CompanyRow, products: ProductRow[]): FlipbookPage[] {
    const pages: FlipbookPage[] = [
      {
        id: cuid(),
        type: 'cover',
        title: company.name,
        subtitle: 'Product catalogue',
        ...(company.banner ? { image: this.asUpload(company.banner) } : {}),
      },
    ];
    if (company.about?.trim()) {
      pages.push({
        id: cuid(),
        type: 'text',
        heading: `About ${company.name}`,
        body: company.about.trim().slice(0, FLIPBOOK_RULES.TEXT_MAX),
      });
    }
    const perPage = FLIPBOOK_RULES.MAX_PRODUCTS_PER_PAGE;
    const room = FLIPBOOK_RULES.MAX_PAGES - pages.length - 1;
    for (let i = 0; i < products.length && Math.ceil((i + 1) / perPage) <= room; i += perPage) {
      pages.push({
        id: cuid(),
        type: 'products',
        productIds: products.slice(i, i + perPage).map((p) => p.id),
      });
    }
    pages.push({
      id: cuid(),
      type: 'contact',
      heading: 'Get in touch',
      note: 'Send an enquiry on Digimart 360 for prices, samples and bulk orders.',
    });
    return pages;
  }

  /** A stored company banner is already a Cloudinary URL; the public id is rebuilt from it. */
  private asUpload(url: string): { url: string; publicId: string } {
    return { url, publicId: this.media.publicIdFromUrl(url) ?? url };
  }

  private imageUrls(page: FlipbookPage): string[] {
    return 'image' in page && page.image ? [page.image.url] : [];
  }

  private imageOf(page: FlipbookPage, url: string): { url: string; publicId: string } | null {
    return 'image' in page && page.image && page.image.url === url ? page.image : null;
  }

  private productView(p: ProductRow): FlipbookProduct {
    const image = p.images[0];
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      image: image ? (toImageOrNull(image.url, image.alt)?.card ?? image.url) : null,
      priceLabel: formatPriceRange(
        p.priceMin ? Number(p.priceMin) : null,
        p.priceMax ? Number(p.priceMax) : null,
        p.priceUnit,
      ),
    };
  }

  private blockers(company: CompanyRow, pageCount: number): FlipbookBlocker[] {
    const blockers: FlipbookBlocker[] = [];
    if (company.status !== CompanyStatus.APPROVED) blockers.push('COMPANY_NOT_APPROVED');
    if (company.planTier < FLIPBOOK_RULES.MIN_TIER) blockers.push('PLAN_REQUIRED');
    if (pageCount === 0) blockers.push('NO_PAGES');
    return blockers;
  }

  private requirePlan(company: CompanyRow): void {
    if (company.planTier < FLIPBOOK_RULES.MIN_TIER) {
      throw new AppException(
        ERROR_CODES.FLIPBOOK_PLAN_REQUIRED,
        BLOCKER_MESSAGES.PLAN_REQUIRED,
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private view(
    company: CompanyRow,
    row: { title: string; status: FlipbookStatus; config: Prisma.JsonValue } | null,
    pages: FlipbookPage[],
    products: ProductRow[],
  ): SellerFlipbook {
    const blockers = this.blockers(company, row ? pages.length : 0);
    return {
      exists: Boolean(row),
      status: row?.status ?? FlipbookStatus.DRAFT,
      title: row?.title ?? `${company.name} catalogue`,
      pages,
      config: row ? parseStoredConfig(row.config) : DEFAULT_FLIPBOOK_CONFIG,
      slug: company.slug,
      publicPath: `/flipbook/${company.slug}`,
      company: { name: company.name, logo: company.logo, city: company.city, state: company.state },
      planName: company.planName,
      planTier: company.planTier,
      minTier: FLIPBOOK_RULES.MIN_TIER,
      canPublish: blockers.length === 0,
      blockers: blockers.map((code) => ({ code, message: BLOCKER_MESSAGES[code] })),
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        image: p.images[0] ? (toImageOrNull(p.images[0].url)?.thumb ?? p.images[0].url) : null,
      })),
    };
  }

  private async company(user: AuthUser): Promise<CompanyRow> {
    if (!user.companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Create your company profile first.',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.prisma.company.findUniqueOrThrow({
      where: { id: user.companyId },
      select: companySelect,
    });
  }

  private invalid(path: string, message: string): AppException {
    return new AppException(ERROR_CODES.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST, [
      { path, message },
    ]);
  }
}
