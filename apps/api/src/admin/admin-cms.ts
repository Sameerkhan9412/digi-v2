import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  type AdminBanner,
  adminBannerSchema,
  type AdminBrand,
  adminBrandSchema,
  type AdminFaq,
  adminFaqSchema,
  type AdminPage,
  type AdminPageRow,
  adminPageRowSchema,
  adminPageSchema,
  type AdminStat,
  adminStatSchema,
  type AdminTestimonial,
  adminTestimonialSchema,
  createBannerSchema,
  createBrandSchema,
  createFaqSchema,
  createStatSchema,
  createTestimonialSchema,
  ERROR_CODES,
  reorderSchema,
  updateBannerSchema,
  updateBrandSchema,
  updateFaqSchema,
  updatePageSchema,
  updateStatSchema,
  updateTestimonialSchema,
} from '@digimart/shared';
import { ApiNoContentResponse, ApiOperation } from '@nestjs/swagger';
import {
  type Banner,
  type Brand,
  type FaqItem,
  Prisma,
  type SiteStat,
  type Testimonial,
} from '@prisma/client';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { toImage, toImageOrNull } from '../common/media/images';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminController } from './admin.guard';
import { sortOrderAt } from './admin-rules';
import { AuditService } from './audit.service';

type Out<S extends z.ZodType> = z.output<S>;
type ImageInput = { url: string; publicId: string } | null | undefined;

/** Homepage collections share list / create / update / delete / reorder. */
export type CmsKind = 'banner' | 'brand' | 'testimonial' | 'stat' | 'faq';

const KIND_LABEL: Record<CmsKind, string> = {
  banner: 'banner',
  brand: 'brand',
  testimonial: 'testimonial',
  stat: 'stat',
  faq: 'FAQ',
};

const toBanner = (row: Banner): AdminBanner => ({
  id: row.id,
  title: row.title,
  subtitle: row.subtitle,
  image: toImage(row.image, row.title),
  mobileImage: toImageOrNull(row.mobileImage, row.title),
  ctaLabel: row.ctaLabel,
  ctaHref: row.ctaHref,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  updatedAt: row.updatedAt.toISOString(),
});

const toBrand = (row: Brand): AdminBrand => ({
  id: row.id,
  name: row.name,
  logo: row.logo,
  href: row.href,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  updatedAt: row.updatedAt.toISOString(),
});

const toTestimonial = (row: Testimonial): AdminTestimonial => ({
  id: row.id,
  name: row.name,
  company: row.company,
  role: row.role,
  quote: row.quote,
  avatar: row.avatar,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  updatedAt: row.updatedAt.toISOString(),
});

const toStat = (row: SiteStat): AdminStat => ({
  id: row.id,
  key: row.key,
  label: row.label,
  value: row.value,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  updatedAt: row.updatedAt.toISOString(),
});

const toFaq = (row: FaqItem): AdminFaq => ({
  id: row.id,
  audience: row.audience,
  question: row.question,
  answer: row.answer,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  updatedAt: row.updatedAt.toISOString(),
});

const ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

/**
 * Homepage content (banners, premium brands, testimonials, trust stats), static pages and the
 * help-centre FAQs (ADR-0012). Every change clears the cached homepage; the web app also
 * revalidates its own cache tags when an admin write succeeds (ADR-0011).
 */
@Injectable()
export class AdminCmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly cms: CmsService,
  ) {}

  /* ───────────── lists ───────────── */

  async banners(): Promise<AdminBanner[]> {
    return (await this.prisma.banner.findMany({ orderBy: ORDER, take: 200 })).map(toBanner);
  }
  async brands(): Promise<AdminBrand[]> {
    return (await this.prisma.brand.findMany({ orderBy: ORDER, take: 500 })).map(toBrand);
  }
  async testimonials(): Promise<AdminTestimonial[]> {
    return (await this.prisma.testimonial.findMany({ orderBy: ORDER, take: 500 })).map(
      toTestimonial,
    );
  }
  async stats(): Promise<AdminStat[]> {
    return (await this.prisma.siteStat.findMany({ orderBy: ORDER, take: 100 })).map(toStat);
  }
  async faqs(): Promise<AdminFaq[]> {
    return (
      await this.prisma.faqItem.findMany({
        orderBy: [{ audience: 'asc' }, ...ORDER],
        take: 1000,
      })
    ).map(toFaq);
  }

  /* ───────────── banners ───────────── */

  async createBanner(admin: AuthUser, input: Out<typeof createBannerSchema>) {
    this.assertCmsImages([input.image, null], [input.mobileImage, null]);
    const row = await this.write(
      admin,
      'banner',
      'create',
      async (tx) =>
        tx.banner.create({
          data: {
            title: input.title,
            subtitle: input.subtitle ?? null,
            image: input.image.url,
            mobileImage: input.mobileImage?.url ?? null,
            ctaLabel: input.ctaLabel ?? null,
            ctaHref: input.ctaHref ?? null,
            isActive: input.isActive,
            sortOrder: input.sortOrder ?? (await this.nextSortOrder('banner')),
          },
        }),
      (r) => r.title,
    );
    return toBanner(row);
  }

  async updateBanner(admin: AuthUser, id: string, input: Out<typeof updateBannerSchema>) {
    const current = await this.prisma.banner.findUnique({ where: { id } });
    if (!current) throw this.notFound('banner');
    this.assertCmsImages([input.image, current.image], [input.mobileImage, current.mobileImage]);
    const { image, mobileImage, ...fields } = input;
    const data: Prisma.BannerUpdateInput = { ...fields };
    if (image) data.image = image.url;
    if (mobileImage !== undefined) data.mobileImage = mobileImage?.url ?? null;
    const row = await this.write(
      admin,
      'banner',
      'update',
      (tx) => tx.banner.update({ where: { id }, data }),
      (r) => r.title,
    );
    await this.cleanupReplaced([current.image, current.mobileImage], [row.image, row.mobileImage]);
    return toBanner(row);
  }

  /* ───────────── brands ───────────── */

  async createBrand(admin: AuthUser, input: Out<typeof createBrandSchema>) {
    this.assertCmsImages([input.logo, null]);
    const row = await this.write(
      admin,
      'brand',
      'create',
      async (tx) =>
        tx.brand.create({
          data: {
            name: input.name,
            logo: input.logo.url,
            href: input.href ?? null,
            isActive: input.isActive,
            sortOrder: input.sortOrder ?? (await this.nextSortOrder('brand')),
          },
        }),
      (r) => r.name,
    );
    return toBrand(row);
  }

  async updateBrand(admin: AuthUser, id: string, input: Out<typeof updateBrandSchema>) {
    const current = await this.prisma.brand.findUnique({ where: { id } });
    if (!current) throw this.notFound('brand');
    this.assertCmsImages([input.logo, current.logo]);
    const { logo, ...fields } = input;
    const data: Prisma.BrandUpdateInput = { ...fields };
    if (logo) data.logo = logo.url;
    const row = await this.write(
      admin,
      'brand',
      'update',
      (tx) => tx.brand.update({ where: { id }, data }),
      (r) => r.name,
    );
    await this.cleanupReplaced([current.logo], [row.logo]);
    return toBrand(row);
  }

  /* ───────────── testimonials ───────────── */

  async createTestimonial(admin: AuthUser, input: Out<typeof createTestimonialSchema>) {
    this.assertCmsImages([input.avatar, null]);
    const row = await this.write(
      admin,
      'testimonial',
      'create',
      async (tx) =>
        tx.testimonial.create({
          data: {
            name: input.name,
            company: input.company ?? null,
            role: input.role,
            quote: input.quote,
            avatar: input.avatar?.url ?? null,
            isActive: input.isActive,
            sortOrder: input.sortOrder ?? (await this.nextSortOrder('testimonial')),
          },
        }),
      (r) => r.name,
    );
    return toTestimonial(row);
  }

  async updateTestimonial(admin: AuthUser, id: string, input: Out<typeof updateTestimonialSchema>) {
    const current = await this.prisma.testimonial.findUnique({ where: { id } });
    if (!current) throw this.notFound('testimonial');
    this.assertCmsImages([input.avatar, current.avatar]);
    const { avatar, ...fields } = input;
    const data: Prisma.TestimonialUpdateInput = { ...fields };
    if (avatar !== undefined) data.avatar = avatar?.url ?? null;
    const row = await this.write(
      admin,
      'testimonial',
      'update',
      (tx) => tx.testimonial.update({ where: { id }, data }),
      (r) => r.name,
    );
    await this.cleanupReplaced([current.avatar], [row.avatar]);
    return toTestimonial(row);
  }

  /* ───────────── stats ───────────── */

  async createStat(admin: AuthUser, input: Out<typeof createStatSchema>) {
    const row = await this.uniqueKey(() =>
      this.write(
        admin,
        'stat',
        'create',
        async (tx) =>
          tx.siteStat.create({
            data: {
              key: input.key,
              label: input.label,
              value: input.value,
              isActive: input.isActive,
              sortOrder: input.sortOrder ?? (await this.nextSortOrder('stat')),
            },
          }),
        (r) => `${r.value} ${r.label}`,
      ),
    );
    return toStat(row);
  }

  async updateStat(admin: AuthUser, id: string, input: Out<typeof updateStatSchema>) {
    const exists = await this.prisma.siteStat.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw this.notFound('stat');
    const row = await this.uniqueKey(() =>
      this.write(
        admin,
        'stat',
        'update',
        (tx) => tx.siteStat.update({ where: { id }, data: input }),
        (r) => `${r.value} ${r.label}`,
      ),
    );
    return toStat(row);
  }

  /* ───────────── FAQs ───────────── */

  async createFaq(admin: AuthUser, input: Out<typeof createFaqSchema>) {
    const row = await this.write(
      admin,
      'faq',
      'create',
      async (tx) =>
        tx.faqItem.create({
          data: {
            audience: input.audience,
            question: input.question,
            answer: input.answer,
            isActive: input.isActive,
            sortOrder: input.sortOrder ?? (await this.nextSortOrder('faq')),
          },
        }),
      (r) => r.question,
    );
    return toFaq(row);
  }

  async updateFaq(admin: AuthUser, id: string, input: Out<typeof updateFaqSchema>) {
    const exists = await this.prisma.faqItem.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw this.notFound('faq');
    const row = await this.write(
      admin,
      'faq',
      'update',
      (tx) => tx.faqItem.update({ where: { id }, data: input }),
      (r) => r.question,
    );
    return toFaq(row);
  }

  /* ───────────── shared: delete and reorder ───────────── */

  async remove(admin: AuthUser, kind: CmsKind, id: string): Promise<void> {
    const removed = await this.prisma.$transaction(async (tx) => {
      const row = await this.deleteRow(tx, kind, id);
      if (!row) return null;
      await this.audit.record(
        {
          actorId: admin.id,
          action: `${kind}.delete`,
          entityType: kind,
          entityId: id,
          summary: `Deleted ${KIND_LABEL[kind]} ${row.label}`,
        },
        tx,
      );
      return row;
    });
    if (!removed) throw this.notFound(kind);
    await this.cleanupReplaced(removed.images, []);
    await this.cms.invalidateHome();
  }

  async reorder(admin: AuthUser, kind: CmsKind, ids: string[]): Promise<void> {
    const existing = await this.allIds(kind);
    if (existing.size !== ids.length || ids.some((id) => !existing.has(id))) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Some fields are invalid.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'ids', message: `Send every ${KIND_LABEL[kind]} exactly once` }],
      );
    }
    await this.prisma.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await this.setSortOrder(tx, kind, id, sortOrderAt(index));
      }
      await this.audit.record(
        {
          actorId: admin.id,
          action: `${kind}.reorder`,
          entityType: kind,
          entityId: 'all',
          summary: `Reordered ${KIND_LABEL[kind]}s`,
        },
        tx,
      );
    });
    await this.cms.invalidateHome();
  }

  /* ───────────── static pages ───────────── */

  async pages(): Promise<AdminPageRow[]> {
    const rows = await this.prisma.cmsPage.findMany({
      orderBy: { slug: 'asc' },
      take: 100,
      select: { slug: true, title: true, isPublished: true, updatedAt: true },
    });
    return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
  }

  async page(slug: string): Promise<AdminPage> {
    const row = await this.prisma.cmsPage.findUnique({
      where: { slug },
      select: {
        slug: true,
        title: true,
        body: true,
        metaDescription: true,
        isPublished: true,
        updatedAt: true,
      },
    });
    if (!row) {
      throw new AppException(ERROR_CODES.PAGE_NOT_FOUND, 'Page not found.', HttpStatus.NOT_FOUND);
    }
    return { ...row, updatedAt: row.updatedAt.toISOString() };
  }

  async updatePage(admin: AuthUser, slug: string, input: Out<typeof updatePageSchema>) {
    await this.page(slug);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.cmsPage.update({ where: { slug }, data: input });
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'page.update',
          entityType: 'page',
          entityId: slug,
          summary: `Edited page “${row.title}”`,
          metadata: {
            fields: Object.keys(input).filter(
              (key) => input[key as keyof typeof input] !== undefined,
            ),
          },
        },
        tx,
      );
    });
    return this.page(slug);
  }

  /* ───────────── helpers ───────────── */

  /** Runs the write and its audit entry in one transaction, then clears the homepage cache. */
  private async write<R extends { id: string }>(
    admin: AuthUser,
    kind: CmsKind,
    verb: 'create' | 'update',
    run: (tx: Prisma.TransactionClient) => Promise<R>,
    label: (row: R) => string,
  ): Promise<R> {
    const row = await this.prisma.$transaction(async (tx) => {
      const result = await run(tx);
      await this.audit.record(
        {
          actorId: admin.id,
          action: `${kind}.${verb}`,
          entityType: kind,
          entityId: result.id,
          summary: `${verb === 'create' ? 'Added' : 'Edited'} ${KIND_LABEL[kind]} ${label(result)}`,
        },
        tx,
      );
      return result;
    });
    await this.cms.invalidateHome();
    return row;
  }

  /** New images must come from the admin upload folder; unchanged URLs (seed data) may stay. */
  private assertCmsImages(...pairs: [ImageInput, string | null][]): void {
    for (const [image, currentUrl] of pairs) {
      if (image && image.url !== currentUrl && !this.media.isCmsUpload(image)) {
        throw new AppException(
          ERROR_CODES.MEDIA_FORBIDDEN,
          'Upload the image through the admin panel first.',
          HttpStatus.FORBIDDEN,
        );
      }
    }
  }

  /** Deletes our own uploads that are no longer used (seed images are never touched). */
  private async cleanupReplaced(before: (string | null)[], after: (string | null)[]) {
    const kept = new Set(after.filter(Boolean));
    const stale = before.filter((url): url is string => Boolean(url) && !kept.has(url));
    await this.media.cleanup(stale.map((url) => this.media.publicIdFromUrl(url)));
  }

  private async uniqueKey<R>(run: () => Promise<R>): Promise<R> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException(
          ERROR_CODES.SLUG_TAKEN,
          'That key is already used.',
          HttpStatus.CONFLICT,
          [{ path: 'key', message: 'Another stat uses this key' }],
        );
      }
      throw error;
    }
  }

  private async nextSortOrder(kind: CmsKind): Promise<number> {
    const p = this.prisma;
    const max = {
      banner: () => p.banner.aggregate({ _max: { sortOrder: true } }),
      brand: () => p.brand.aggregate({ _max: { sortOrder: true } }),
      testimonial: () => p.testimonial.aggregate({ _max: { sortOrder: true } }),
      stat: () => p.siteStat.aggregate({ _max: { sortOrder: true } }),
      faq: () => p.faqItem.aggregate({ _max: { sortOrder: true } }),
    }[kind];
    return ((await max())._max.sortOrder ?? 0) + 10;
  }

  private async allIds(kind: CmsKind): Promise<Set<string>> {
    const p = this.prisma;
    const select = { id: true } as const;
    const rows = await {
      banner: () => p.banner.findMany({ select }),
      brand: () => p.brand.findMany({ select }),
      testimonial: () => p.testimonial.findMany({ select }),
      stat: () => p.siteStat.findMany({ select }),
      faq: () => p.faqItem.findMany({ select }),
    }[kind]();
    return new Set(rows.map((row) => row.id));
  }

  private async setSortOrder(
    tx: Prisma.TransactionClient,
    kind: CmsKind,
    id: string,
    sortOrder: number,
  ): Promise<void> {
    const args = { where: { id }, data: { sortOrder } };
    switch (kind) {
      case 'banner':
        await tx.banner.update(args);
        return;
      case 'brand':
        await tx.brand.update(args);
        return;
      case 'testimonial':
        await tx.testimonial.update(args);
        return;
      case 'stat':
        await tx.siteStat.update(args);
        return;
      case 'faq':
        await tx.faqItem.update(args);
    }
  }

  /** Deletes one row; returns its label and image URLs, or null when it does not exist. */
  private async deleteRow(
    tx: Prisma.TransactionClient,
    kind: CmsKind,
    id: string,
  ): Promise<{ label: string; images: (string | null)[] } | null> {
    const where = { id };
    try {
      switch (kind) {
        case 'banner': {
          const row = await tx.banner.delete({ where });
          return { label: row.title, images: [row.image, row.mobileImage] };
        }
        case 'brand': {
          const row = await tx.brand.delete({ where });
          return { label: row.name, images: [row.logo] };
        }
        case 'testimonial': {
          const row = await tx.testimonial.delete({ where });
          return { label: row.name, images: [row.avatar] };
        }
        case 'stat': {
          const row = await tx.siteStat.delete({ where });
          return { label: row.label, images: [] };
        }
        case 'faq': {
          const row = await tx.faqItem.delete({ where });
          return { label: row.question, images: [] };
        }
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      throw error;
    }
  }

  private notFound(kind: CmsKind) {
    return new AppException(
      ERROR_CODES.CMS_ITEM_NOT_FOUND,
      `That ${KIND_LABEL[kind]} no longer exists.`,
      HttpStatus.NOT_FOUND,
    );
  }
}

/* ───────────── controllers ───────────── */

const NOT_FOUND = { status: 404, description: 'CMS_ITEM_NOT_FOUND' };
const MEDIA = {
  status: 403,
  description: 'MEDIA_FORBIDDEN (image not uploaded with purpose "cms")',
};
const INVALID = { status: 400, description: 'VALIDATION_FAILED' };

function pipe<S extends z.ZodType>(schema: S) {
  return new ZodValidationPipe(schema);
}

@AdminController('admin')
@Controller('admin')
export class AdminHomepageController {
  constructor(private readonly cms: AdminCmsService) {}

  /* banners */

  @Get('banners')
  @ApiOperation({ operationId: 'listAdminBanners', summary: 'Homepage hero banners (all)' })
  @ApiOkEnvelope({ name: 'AdminBannerList', schema: z.array(adminBannerSchema) })
  banners(): Promise<AdminBanner[]> {
    return this.cms.banners();
  }

  @Post('banners')
  @ApiOperation({
    operationId: 'createAdminBanner',
    summary: 'Add a hero banner (the homepage shows the first 6 active ones)',
  })
  @ApiZodBody('CreateBannerInput', createBannerSchema)
  @ApiOkEnvelope({ name: 'AdminBanner', schema: adminBannerSchema }, { status: 201 })
  @ApiErrorResponses(INVALID, MEDIA)
  createBanner(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(createBannerSchema)) body: Out<typeof createBannerSchema>,
  ): Promise<AdminBanner> {
    return this.cms.createBanner(admin, body);
  }

  @Patch('banners/:id')
  @ApiOperation({ operationId: 'updateAdminBanner', summary: 'Edit a hero banner' })
  @ApiZodBody('UpdateBannerInput', updateBannerSchema)
  @ApiOkEnvelope({ name: 'AdminBanner', schema: adminBannerSchema })
  @ApiErrorResponses(INVALID, MEDIA, NOT_FOUND)
  updateBanner(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(pipe(updateBannerSchema)) body: Out<typeof updateBannerSchema>,
  ): Promise<AdminBanner> {
    return this.cms.updateBanner(admin, id, body);
  }

  /* brands */

  @Get('brands')
  @ApiOperation({ operationId: 'listAdminBrands', summary: 'Premium brands logo strip (all)' })
  @ApiOkEnvelope({ name: 'AdminBrandList', schema: z.array(adminBrandSchema) })
  brands(): Promise<AdminBrand[]> {
    return this.cms.brands();
  }

  @Post('brands')
  @ApiOperation({ operationId: 'createAdminBrand', summary: 'Add a premium brand logo' })
  @ApiZodBody('CreateBrandInput', createBrandSchema)
  @ApiOkEnvelope({ name: 'AdminBrand', schema: adminBrandSchema }, { status: 201 })
  @ApiErrorResponses(INVALID, MEDIA)
  createBrand(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(createBrandSchema)) body: Out<typeof createBrandSchema>,
  ): Promise<AdminBrand> {
    return this.cms.createBrand(admin, body);
  }

  @Patch('brands/:id')
  @ApiOperation({ operationId: 'updateAdminBrand', summary: 'Edit a premium brand' })
  @ApiZodBody('UpdateBrandInput', updateBrandSchema)
  @ApiOkEnvelope({ name: 'AdminBrand', schema: adminBrandSchema })
  @ApiErrorResponses(INVALID, MEDIA, NOT_FOUND)
  updateBrand(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(pipe(updateBrandSchema)) body: Out<typeof updateBrandSchema>,
  ): Promise<AdminBrand> {
    return this.cms.updateBrand(admin, id, body);
  }

  /* testimonials */

  @Get('testimonials')
  @ApiOperation({ operationId: 'listAdminTestimonials', summary: 'Testimonials (all)' })
  @ApiOkEnvelope({ name: 'AdminTestimonialList', schema: z.array(adminTestimonialSchema) })
  testimonials(): Promise<AdminTestimonial[]> {
    return this.cms.testimonials();
  }

  @Post('testimonials')
  @ApiOperation({ operationId: 'createAdminTestimonial', summary: 'Add a testimonial' })
  @ApiZodBody('CreateTestimonialInput', createTestimonialSchema)
  @ApiOkEnvelope({ name: 'AdminTestimonial', schema: adminTestimonialSchema }, { status: 201 })
  @ApiErrorResponses(INVALID, MEDIA)
  createTestimonial(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(createTestimonialSchema)) body: Out<typeof createTestimonialSchema>,
  ): Promise<AdminTestimonial> {
    return this.cms.createTestimonial(admin, body);
  }

  @Patch('testimonials/:id')
  @ApiOperation({ operationId: 'updateAdminTestimonial', summary: 'Edit a testimonial' })
  @ApiZodBody('UpdateTestimonialInput', updateTestimonialSchema)
  @ApiOkEnvelope({ name: 'AdminTestimonial', schema: adminTestimonialSchema })
  @ApiErrorResponses(INVALID, MEDIA, NOT_FOUND)
  updateTestimonial(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(pipe(updateTestimonialSchema)) body: Out<typeof updateTestimonialSchema>,
  ): Promise<AdminTestimonial> {
    return this.cms.updateTestimonial(admin, id, body);
  }

  /* stats */

  @Get('stats')
  @ApiOperation({ operationId: 'listAdminStats', summary: 'Homepage trust stats (all)' })
  @ApiOkEnvelope({ name: 'AdminStatList', schema: z.array(adminStatSchema) })
  stats(): Promise<AdminStat[]> {
    return this.cms.stats();
  }

  @Post('stats')
  @ApiOperation({ operationId: 'createAdminStat', summary: 'Add a trust stat ("10L+ Products")' })
  @ApiZodBody('CreateStatInput', createStatSchema)
  @ApiOkEnvelope({ name: 'AdminStat', schema: adminStatSchema }, { status: 201 })
  @ApiErrorResponses(INVALID, { status: 409, description: 'SLUG_TAKEN (key)' })
  createStat(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(createStatSchema)) body: Out<typeof createStatSchema>,
  ): Promise<AdminStat> {
    return this.cms.createStat(admin, body);
  }

  @Patch('stats/:id')
  @ApiOperation({ operationId: 'updateAdminStat', summary: 'Edit a trust stat' })
  @ApiZodBody('UpdateStatInput', updateStatSchema)
  @ApiOkEnvelope({ name: 'AdminStat', schema: adminStatSchema })
  @ApiErrorResponses(INVALID, NOT_FOUND, { status: 409, description: 'SLUG_TAKEN (key)' })
  updateStat(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(pipe(updateStatSchema)) body: Out<typeof updateStatSchema>,
  ): Promise<AdminStat> {
    return this.cms.updateStat(admin, id, body);
  }

  /* FAQs */

  @Get('faqs')
  @ApiOperation({ operationId: 'listAdminFaqs', summary: 'Help-centre FAQs (all audiences)' })
  @ApiOkEnvelope({ name: 'AdminFaqList', schema: z.array(adminFaqSchema) })
  faqs(): Promise<AdminFaq[]> {
    return this.cms.faqs();
  }

  @Post('faqs')
  @ApiOperation({ operationId: 'createAdminFaq', summary: 'Add an FAQ to /help' })
  @ApiZodBody('CreateFaqInput', createFaqSchema)
  @ApiOkEnvelope({ name: 'AdminFaq', schema: adminFaqSchema }, { status: 201 })
  @ApiErrorResponses(INVALID)
  createFaq(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(createFaqSchema)) body: Out<typeof createFaqSchema>,
  ): Promise<AdminFaq> {
    return this.cms.createFaq(admin, body);
  }

  @Patch('faqs/:id')
  @ApiOperation({ operationId: 'updateAdminFaq', summary: 'Edit an FAQ' })
  @ApiZodBody('UpdateFaqInput', updateFaqSchema)
  @ApiOkEnvelope({ name: 'AdminFaq', schema: adminFaqSchema })
  @ApiErrorResponses(INVALID, NOT_FOUND)
  updateFaq(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(pipe(updateFaqSchema)) body: Out<typeof updateFaqSchema>,
  ): Promise<AdminFaq> {
    return this.cms.updateFaq(admin, id, body);
  }

  /* delete and reorder, per collection */

  @Delete('banners/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'deleteAdminBanner', summary: 'Delete a banner' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses(NOT_FOUND)
  async deleteBanner(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<void> {
    await this.cms.remove(admin, 'banner', id);
  }

  @Post('banners/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'reorderAdminBanners',
    summary: 'Set the display order of every banner (send each id once)',
  })
  @ApiZodBody('ReorderInput', reorderSchema)
  @ApiNoContentResponse({ description: 'Reordered' })
  @ApiErrorResponses(INVALID)
  async reorderBanners(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(reorderSchema)) body: Out<typeof reorderSchema>,
  ): Promise<void> {
    await this.cms.reorder(admin, 'banner', body.ids);
  }

  @Delete('brands/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'deleteAdminBrand', summary: 'Delete a brand' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses(NOT_FOUND)
  async deleteBrand(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<void> {
    await this.cms.remove(admin, 'brand', id);
  }

  @Post('brands/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'reorderAdminBrands',
    summary: 'Set the display order of every brand (send each id once)',
  })
  @ApiZodBody('ReorderInput', reorderSchema)
  @ApiNoContentResponse({ description: 'Reordered' })
  @ApiErrorResponses(INVALID)
  async reorderBrands(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(reorderSchema)) body: Out<typeof reorderSchema>,
  ): Promise<void> {
    await this.cms.reorder(admin, 'brand', body.ids);
  }

  @Delete('testimonials/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'deleteAdminTestimonial', summary: 'Delete a testimonial' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses(NOT_FOUND)
  async deleteTestimonial(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<void> {
    await this.cms.remove(admin, 'testimonial', id);
  }

  @Post('testimonials/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'reorderAdminTestimonials',
    summary: 'Set the display order of every testimonial (send each id once)',
  })
  @ApiZodBody('ReorderInput', reorderSchema)
  @ApiNoContentResponse({ description: 'Reordered' })
  @ApiErrorResponses(INVALID)
  async reorderTestimonials(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(reorderSchema)) body: Out<typeof reorderSchema>,
  ): Promise<void> {
    await this.cms.reorder(admin, 'testimonial', body.ids);
  }

  @Delete('stats/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'deleteAdminStat', summary: 'Delete a stat' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses(NOT_FOUND)
  async deleteStat(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<void> {
    await this.cms.remove(admin, 'stat', id);
  }

  @Post('stats/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'reorderAdminStats',
    summary: 'Set the display order of every stat (send each id once)',
  })
  @ApiZodBody('ReorderInput', reorderSchema)
  @ApiNoContentResponse({ description: 'Reordered' })
  @ApiErrorResponses(INVALID)
  async reorderStats(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(reorderSchema)) body: Out<typeof reorderSchema>,
  ): Promise<void> {
    await this.cms.reorder(admin, 'stat', body.ids);
  }

  @Delete('faqs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'deleteAdminFaq', summary: 'Delete a FAQ' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses(NOT_FOUND)
  async deleteFaq(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<void> {
    await this.cms.remove(admin, 'faq', id);
  }

  @Post('faqs/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'reorderAdminFaqs',
    summary: 'Set the display order of every FAQ (send each id once)',
  })
  @ApiZodBody('ReorderInput', reorderSchema)
  @ApiNoContentResponse({ description: 'Reordered' })
  @ApiErrorResponses(INVALID)
  async reorderFaqs(
    @CurrentUser() admin: AuthUser,
    @Body(pipe(reorderSchema)) body: Out<typeof reorderSchema>,
  ): Promise<void> {
    await this.cms.reorder(admin, 'faq', body.ids);
  }
}

@AdminController('admin')
@Controller('admin/pages')
export class AdminPagesController {
  constructor(private readonly cms: AdminCmsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminPages',
    summary: 'Static pages (about, contact, terms, privacy, grievance)',
  })
  @ApiOkEnvelope({ name: 'AdminPageRowList', schema: z.array(adminPageRowSchema) })
  list(): Promise<AdminPageRow[]> {
    return this.cms.pages();
  }

  @Get(':slug')
  @ApiOperation({ operationId: 'getAdminPage', summary: 'One static page, published or not' })
  @ApiOkEnvelope({ name: 'AdminPage', schema: adminPageSchema })
  @ApiErrorResponses({ status: 404, description: 'PAGE_NOT_FOUND' })
  detail(@Param('slug') slug: string): Promise<AdminPage> {
    return this.cms.page(slug);
  }

  @Patch(':slug')
  @ApiOperation({
    operationId: 'updateAdminPage',
    summary: 'Edit a static page (Markdown subset: #/## headings, paragraphs, - lists, **bold**)',
  })
  @ApiZodBody('UpdatePageInput', updatePageSchema)
  @ApiOkEnvelope({ name: 'AdminPage', schema: adminPageSchema })
  @ApiErrorResponses(INVALID, { status: 404, description: 'PAGE_NOT_FOUND' })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('slug') slug: string,
    @Body(pipe(updatePageSchema)) body: Out<typeof updatePageSchema>,
  ): Promise<AdminPage> {
    return this.cms.updatePage(admin, slug, body);
  }
}
