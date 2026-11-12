import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AdminProductDetail,
  adminProductDetailSchema,
  type AdminProductQuery,
  adminProductQuerySchema,
  type AdminProductRow,
  adminProductRowSchema,
  ERROR_CODES,
  moderateProductSchema,
  updateAdminProductSchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import { Prisma, ProductStatus } from '@prisma/client';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { toImage, toImageOrNull } from '../common/media/images';
import { type PageRequest, pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { toNumber } from '../search/cards.service';
import { AdminController } from './admin.guard';
import { invalidTransition, productTransition } from './admin-rules';
import { AuditService } from './audit.service';

type Moderate = z.output<typeof moderateProductSchema>;

const rowSelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  rejectionReason: true,
  isFeatured: true,
  isService: true,
  priceMin: true,
  priceMax: true,
  priceUnit: true,
  views: true,
  createdAt: true,
  updatedAt: true,
  images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } },
  category: { select: { id: true, name: true, slug: true } },
  company: { select: { id: true, name: true, slug: true, status: true } },
} satisfies Prisma.ProductSelect;

const detailSelect = {
  ...rowSelect,
  description: true,
  moq: true,
  moqUnit: true,
  brand: true,
  publishedAt: true,
  images: { orderBy: { sortOrder: 'asc' }, select: { url: true, alt: true } },
  specs: { orderBy: { sortOrder: 'asc' }, select: { label: true, value: true } },
} satisfies Prisma.ProductSelect;

type RowRecord = Prisma.ProductGetPayload<{ select: typeof rowSelect }>;
type DetailRecord = Prisma.ProductGetPayload<{ select: typeof detailSelect }>;

const SORTS: Record<AdminProductQuery['sort'], Prisma.ProductOrderByWithRelationInput> = {
  updated: { updatedAt: 'desc' },
  // The review queue is first come, first served.
  oldest: { updatedAt: 'asc' },
  newest: { createdAt: 'desc' },
  views: { views: 'desc' },
};

function toRow(product: RowRecord): AdminProductRow {
  const cover = product.images[0];
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    image: cover ? toImageOrNull(cover.url, cover.alt ?? product.name) : null,
    category: product.category,
    company: product.company,
    status: product.status,
    rejectionReason: product.rejectionReason,
    isFeatured: product.isFeatured,
    isService: product.isService,
    priceMin: toNumber(product.priceMin),
    priceMax: toNumber(product.priceMax),
    priceUnit: product.priceUnit,
    views: product.views,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

function toDetail(product: DetailRecord): AdminProductDetail {
  return {
    ...toRow(product),
    description: product.description,
    moq: product.moq,
    moqUnit: product.moqUnit,
    brand: product.brand,
    publishedAt: product.publishedAt?.toISOString() ?? null,
    images: product.images.map((image) => toImage(image.url, image.alt ?? product.name)),
    specs: product.specs,
  };
}

@Injectable()
export class AdminProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly cms: CmsService,
  ) {}

  async list(
    query: AdminProductQuery,
    page: PageRequest,
  ): Promise<{ items: AdminProductRow[]; total: number }> {
    const where: Prisma.ProductWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { brand: { contains: query.q, mode: 'insensitive' } },
              { company: { name: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [SORTS[query.sort], { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: rowSelect,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { items: rows.map(toRow), total };
  }

  async detail(id: string): Promise<AdminProductDetail> {
    const product = await this.prisma.product.findUnique({ where: { id }, select: detailSelect });
    if (!product) throw this.notFound();
    return toDetail(product);
  }

  async moderate(admin: AuthUser, id: string, input: Moderate): Promise<AdminProductDetail> {
    const current = await this.prisma.product.findUnique({
      where: { id },
      select: {
        name: true,
        status: true,
        publishedAt: true,
        company: { select: { ownerId: true } },
      },
    });
    if (!current) throw this.notFound();
    const status = productTransition(current.status, input.action);
    if (!status) throw invalidTransition('product', current.status, input.action);

    const approving = status === ProductStatus.ACTIVE;
    const reason = approving ? null : (input.reason ?? null);
    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: approving
          ? // Clearing the reason means the seller's next "Publish" goes live directly.
            { status, rejectionReason: null, publishedAt: current.publishedAt ?? new Date() }
          : { status, rejectionReason: reason, isFeatured: false },
      });
      await this.audit.record(
        {
          actorId: admin.id,
          action: `product.${input.action}`,
          entityType: 'product',
          entityId: id,
          summary: `${approving ? 'Approved' : 'Rejected'} ${current.name}`,
          reason,
          metadata: { from: current.status, to: status },
        },
        tx,
      );
    });

    await this.notifications.notify({
      userId: current.company.ownerId,
      type: 'ACCOUNT',
      title: approving ? `“${current.name}” is live` : `“${current.name}” needs changes`,
      body: approving
        ? 'Your product passed review and is now visible to buyers.'
        : `Reason: ${reason}. Edit the product and resubmit it for review.`,
      link: `/seller/products/${id}`,
      ctaLabel: approving ? 'View product' : 'Edit product',
    });
    await this.cms.invalidateHome();
    return this.detail(id);
  }

  async setFeatured(admin: AuthUser, id: string, isFeatured: boolean): Promise<AdminProductDetail> {
    const current = await this.prisma.product.findUnique({
      where: { id },
      select: { name: true, status: true, isFeatured: true },
    });
    if (!current) throw this.notFound();
    if (isFeatured && current.status !== ProductStatus.ACTIVE) {
      throw new AppException(
        ERROR_CODES.INVALID_STATUS_TRANSITION,
        'Only live products can be featured.',
        HttpStatus.CONFLICT,
      );
    }
    if (current.isFeatured !== isFeatured) {
      await this.prisma.$transaction(async (tx) => {
        await tx.product.update({ where: { id }, data: { isFeatured } });
        await this.audit.record(
          {
            actorId: admin.id,
            action: isFeatured ? 'product.feature' : 'product.unfeature',
            entityType: 'product',
            entityId: id,
            summary: `${isFeatured ? 'Featured' : 'Unfeatured'} ${current.name}`,
          },
          tx,
        );
      });
      await this.cms.invalidateHome();
    }
    return this.detail(id);
  }

  private notFound() {
    return new AppException(
      ERROR_CODES.PRODUCT_NOT_FOUND,
      'Product not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}

@AdminController('admin')
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminProducts',
    summary: 'Products in any status (use status=PENDING&sort=oldest for the review queue)',
  })
  @ApiZodQuery(adminProductQuerySchema)
  @ApiOkEnvelope(
    { name: 'AdminProductRowList', schema: z.array(adminProductRowSchema) },
    { paginated: true },
  )
  async list(
    @Query(new ZodValidationPipe(adminProductQuerySchema)) query: AdminProductQuery,
  ): Promise<Envelope<AdminProductRow[]>> {
    const page = resolvePage(query);
    const result = await this.products.list(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getAdminProduct', summary: 'One product with images and specs' })
  @ApiOkEnvelope({ name: 'AdminProductDetail', schema: adminProductDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'PRODUCT_NOT_FOUND' })
  detail(@Param('id') id: string): Promise<AdminProductDetail> {
    return this.products.detail(id);
  }

  @Post(':id/moderate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'moderateAdminProduct',
    summary: 'Approve or reject a product',
    description:
      '`approve` (pending or rejected) puts it live and clears the rejection reason. `reject` (pending or live) needs a `reason`, which the seller sees, and removes it from Featured. The seller is notified. Drafts cannot be moderated.',
  })
  @ApiZodBody('ModerateProductInput', moderateProductSchema)
  @ApiOkEnvelope({ name: 'AdminProductDetail', schema: adminProductDetailSchema })
  @ApiErrorResponses(
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
    { status: 409, description: 'INVALID_STATUS_TRANSITION' },
  )
  moderate(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderateProductSchema)) body: Moderate,
  ): Promise<AdminProductDetail> {
    return this.products.moderate(admin, id, body);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateAdminProduct',
    summary: 'Feature or unfeature a live product on the homepage',
  })
  @ApiZodBody('UpdateAdminProductInput', updateAdminProductSchema)
  @ApiOkEnvelope({ name: 'AdminProductDetail', schema: adminProductDetailSchema })
  @ApiErrorResponses(
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
    { status: 409, description: 'INVALID_STATUS_TRANSITION (not live)' },
  )
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAdminProductSchema))
    body: z.output<typeof updateAdminProductSchema>,
  ): Promise<AdminProductDetail> {
    return this.products.setFeatured(admin, id, body.isFeatured);
  }
}
