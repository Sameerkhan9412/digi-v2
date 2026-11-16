import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type BulkExportRow,
  type createProductSchema,
  ERROR_CODES,
  formatSpecifications,
  type SellerCategoryOption,
  type SellerProductDetail,
  type SellerProductQuery,
  type SellerProductRow,
  slugify,
  type updateProductSchema,
} from '@digimart/shared';
import { Prisma, ProductStatus } from '@prisma/client';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { toImage, toImageOrNull } from '../common/media/images';
import { type PageRequest } from '../common/pagination';
import { EntitlementsService } from '../billing/entitlements.service';
import { CmsService } from '../cms/cms.service';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { toNumber } from '../search/cards.service';
import { SellerCompanyService } from './seller-company.service';

type CreateProduct = z.output<typeof createProductSchema>;
type UpdateProduct = z.output<typeof updateProductSchema>;
type ImageInput = CreateProduct['images'][number];

const rowSelect = {
  id: true,
  slug: true,
  name: true,
  priceMin: true,
  priceMax: true,
  priceUnit: true,
  isService: true,
  status: true,
  rejectionReason: true,
  isFeatured: true,
  views: true,
  createdAt: true,
  updatedAt: true,
  images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } },
  category: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.ProductSelect;

const detailSelect = {
  ...rowSelect,
  description: true,
  moq: true,
  moqUnit: true,
  brand: true,
  publishedAt: true,
  images: { orderBy: { sortOrder: 'asc' }, select: { url: true, alt: true, publicId: true } },
  specs: { orderBy: { sortOrder: 'asc' }, select: { label: true, value: true } },
  category: {
    select: {
      id: true,
      name: true,
      slug: true,
      specTemplate: true,
      parent: { select: { id: true, name: true, slug: true } },
    },
  },
} satisfies Prisma.ProductSelect;

type RowRecord = Prisma.ProductGetPayload<{ select: typeof rowSelect }>;
type DetailRecord = Prisma.ProductGetPayload<{ select: typeof detailSelect }>;

const SORTS: Record<SellerProductQuery['sort'], Prisma.ProductOrderByWithRelationInput> = {
  updated: { updatedAt: 'desc' },
  newest: { createdAt: 'desc' },
  views: { views: 'desc' },
  name: { name: 'asc' },
};

/** `specTemplate` is JSON; keep only string labels. */
export const specLabels = (value: Prisma.JsonValue): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function toRow(product: RowRecord): SellerProductRow {
  const cover = product.images[0];
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    image: cover ? toImageOrNull(cover.url, cover.alt ?? product.name) : null,
    category: product.category,
    priceMin: toNumber(product.priceMin),
    priceMax: toNumber(product.priceMax),
    priceUnit: product.priceUnit,
    isService: product.isService,
    status: product.status,
    rejectionReason: product.rejectionReason,
    isFeatured: product.isFeatured,
    views: product.views,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

function toDetail(product: DetailRecord): SellerProductDetail {
  return {
    ...toRow(product),
    description: product.description,
    moq: product.moq,
    moqUnit: product.moqUnit,
    brand: product.brand,
    publishedAt: product.publishedAt?.toISOString() ?? null,
    images: product.images.map((image) => ({
      ...toImage(image.url, image.alt),
      publicId: image.publicId,
    })),
    specs: product.specs,
    category: {
      id: product.category.id,
      name: product.category.name,
      slug: product.category.slug,
      parent: product.category.parent,
      specTemplate: specLabels(product.category.specTemplate),
    },
  };
}

/**
 * Status after "Publish" (ADR-0010): approved sellers' listings go live at once and are
 * moderated afterwards. A product that moderation rejected (or that is already waiting for
 * review) goes back to the review queue instead, so a rejection cannot be bypassed by editing.
 */
export function publishedStatus(current: {
  status: ProductStatus;
  rejectionReason: string | null;
}): ProductStatus {
  return current.rejectionReason !== null || current.status === ProductStatus.PENDING
    ? ProductStatus.PENDING
    : ProductStatus.ACTIVE;
}

/** The seller's own catalogue: list, edit form, create, update, duplicate, delete. */
@Injectable()
export class SellerProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly companies: SellerCompanyService,
    private readonly entitlements: EntitlementsService,
    private readonly cms: CmsService,
  ) {}

  /** Selectable categories: active leaves of the tree, with suggested spec labels. */
  async categories(): Promise<SellerCategoryOption[]> {
    const rows = await this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        parentId: true,
        specTemplate: true,
        parent: { select: { id: true, name: true, slug: true } },
      },
    });
    const parents = new Set(rows.map((row) => row.parentId).filter(Boolean));
    return rows
      .filter((row) => !parents.has(row.id))
      .map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        parent: row.parent,
        specTemplate: specLabels(row.specTemplate),
      }));
  }

  async list(
    user: AuthUser,
    query: SellerProductQuery,
    page: PageRequest,
  ): Promise<{ items: SellerProductRow[]; total: number }> {
    const companyId = this.companies.requireCompany(user);
    const where: Prisma.ProductWhereInput = {
      companyId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { brand: { contains: query.q, mode: 'insensitive' } },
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

  /**
   * One page of the seller's products in the bulk upload's column layout (ADR-0025), oldest first
   * so pages do not shift while the seller edits. `image_urls` stays empty: photos already on a
   * product are not touched by an upload.
   */
  async exportRows(
    user: AuthUser,
    page: PageRequest,
  ): Promise<{ rows: BulkExportRow[]; total: number }> {
    const companyId = this.companies.requireCompany(user);
    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where: { companyId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: page.offset,
        take: page.limit,
        select: {
          id: true,
          name: true,
          description: true,
          isService: true,
          priceMin: true,
          priceMax: true,
          priceUnit: true,
          moq: true,
          moqUnit: true,
          brand: true,
          status: true,
          specs: { orderBy: { sortOrder: 'asc' }, select: { label: true, value: true } },
          category: { select: { name: true, parent: { select: { name: true } } } },
        },
      }),
      this.prisma.product.count({ where: { companyId } }),
    ]);
    const text = (value: string | number | null): string => (value === null ? '' : String(value));
    return {
      total,
      rows: products.map((product) => ({
        id: product.id,
        name: product.name,
        // "Parent > Name" always resolves, even when two parents have a child of the same name.
        category: product.category.parent
          ? `${product.category.parent.name} > ${product.category.name}`
          : product.category.name,
        type: product.isService ? 'Service' : 'Product',
        description: text(product.description),
        price_min: text(toNumber(product.priceMin)),
        price_max: text(toNumber(product.priceMax)),
        price_unit: text(product.priceUnit),
        moq: text(product.moq),
        moq_unit: text(product.moqUnit),
        brand: text(product.brand),
        specifications: formatSpecifications(product.specs),
        status: product.status,
      })),
    };
  }

  /** Which of these product ids belong to the caller's company? */
  async ownedIds(user: AuthUser, ids: string[]): Promise<Set<string>> {
    const companyId = this.companies.requireCompany(user);
    if (ids.length === 0) return new Set();
    const owned = await this.prisma.product.findMany({
      where: { companyId, id: { in: ids } },
      select: { id: true },
    });
    return new Set(owned.map((product) => product.id));
  }

  async detail(user: AuthUser, id: string): Promise<SellerProductDetail> {
    const companyId = this.companies.requireCompany(user);
    const product = await this.prisma.product.findFirst({
      where: { id, companyId },
      select: detailSelect,
    });
    if (!product) throw this.notFound();
    return toDetail(product);
  }

  async create(user: AuthUser, input: CreateProduct): Promise<SellerProductDetail> {
    const companyId = this.companies.requireCompany(user);
    await this.entitlements.assertCanAddProduct(companyId);
    if (input.publish) await this.entitlements.assertCanPublish(companyId, null);
    await this.assertSelectableCategory(input.categoryId);
    this.assertOwnedImages(user, input.images, new Set());

    const company = await this.prisma.company.findUniqueOrThrow({
      where: { id: companyId },
      select: { city: true },
    });
    const status = input.publish ? ProductStatus.ACTIVE : ProductStatus.DRAFT;
    const { publish, images, specs, ...fields } = input;
    void publish;
    const product = await this.prisma.product.create({
      data: {
        ...fields,
        companyId,
        slug: await this.freeSlug(input.name, company.city),
        status,
        publishedAt: status === ProductStatus.ACTIVE ? new Date() : null,
        images: { create: images.map((image, index) => ({ ...image, sortOrder: index })) },
        specs: { create: specs.map((spec, index) => ({ ...spec, sortOrder: index })) },
      },
      select: detailSelect,
    });
    return toDetail(product);
  }

  async update(user: AuthUser, id: string, input: UpdateProduct): Promise<SellerProductDetail> {
    const companyId = this.companies.requireCompany(user);
    const current = await this.prisma.product.findFirst({
      where: { id, companyId },
      select: {
        status: true,
        rejectionReason: true,
        publishedAt: true,
        priceMin: true,
        priceMax: true,
        categoryId: true,
        images: { select: { url: true, publicId: true } },
      },
    });
    if (!current) throw this.notFound();

    if (input.categoryId !== undefined && input.categoryId !== current.categoryId) {
      await this.assertSelectableCategory(input.categoryId);
    }
    const priceMin = input.priceMin !== undefined ? input.priceMin : toNumber(current.priceMin);
    const priceMax = input.priceMax !== undefined ? input.priceMax : toNumber(current.priceMax);
    if (priceMin != null && priceMax != null && priceMax < priceMin) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Some fields are invalid.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'priceMax', message: 'Maximum price must be at least the minimum price' }],
      );
    }
    if (input.images) {
      // Images already on this product (including seeded ones) may stay; new ones must be ours.
      this.assertOwnedImages(user, input.images, new Set(current.images.map((i) => i.url)));
    }

    const { publish, images, specs, ...fields } = input;
    const data: Prisma.ProductUncheckedUpdateInput = { ...fields };
    const live =
      current.status === ProductStatus.ACTIVE || current.status === ProductStatus.PENDING;
    if (publish === true && !live) await this.entitlements.assertCanPublish(companyId, id);
    if (publish === true) {
      data.status = publishedStatus(current);
      if (data.status === ProductStatus.ACTIVE && !current.publishedAt)
        data.publishedAt = new Date();
    } else if (publish === false) {
      data.status = ProductStatus.DRAFT;
    }

    const product = await this.prisma.$transaction(async (tx) => {
      if (images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({
          data: images.map((image, index) => ({ ...image, productId: id, sortOrder: index })),
        });
      }
      if (specs) {
        await tx.productSpec.deleteMany({ where: { productId: id } });
        await tx.productSpec.createMany({
          data: specs.map((spec, index) => ({ ...spec, productId: id, sortOrder: index })),
        });
      }
      return tx.product.update({ where: { id }, data, select: detailSelect });
    });

    if (images) {
      const kept = new Set(images.map((image) => image.publicId));
      await this.cleanupUnreferenced(
        current.images.map((image) => image.publicId).filter((publicId) => !kept.has(publicId!)),
      );
    }
    return toDetail(product);
  }

  /** Uses (or frees) one of the plan's homepage featured slots. Live products only. */
  async setFeatured(user: AuthUser, id: string, featured: boolean): Promise<SellerProductDetail> {
    const companyId = this.companies.requireCompany(user);
    const product = await this.prisma.product.findFirst({
      where: { id, companyId },
      select: { status: true, isFeatured: true },
    });
    if (!product) throw this.notFound();
    if (featured && !product.isFeatured) {
      if (product.status !== ProductStatus.ACTIVE) {
        throw new AppException(
          ERROR_CODES.INVALID_STATUS_TRANSITION,
          'Only live products can be featured.',
          HttpStatus.CONFLICT,
        );
      }
      await this.entitlements.assertCanFeature(companyId, id);
    }
    const updated = await this.prisma.product.update({
      where: { id },
      data: { isFeatured: featured },
      select: detailSelect,
    });
    await this.cms.invalidateHome();
    return toDetail(updated);
  }

  /** Copies a product as a new draft ("… (copy)"), sharing its images. */
  async duplicate(user: AuthUser, id: string): Promise<SellerProductDetail> {
    const companyId = this.companies.requireCompany(user);
    const source = await this.prisma.product.findFirst({
      where: { id, companyId },
      select: {
        name: true,
        categoryId: true,
        description: true,
        priceMin: true,
        priceMax: true,
        priceUnit: true,
        moq: true,
        moqUnit: true,
        brand: true,
        isService: true,
        images: {
          orderBy: { sortOrder: 'asc' },
          select: { url: true, publicId: true, alt: true, sortOrder: true },
        },
        specs: {
          orderBy: { sortOrder: 'asc' },
          select: { label: true, value: true, sortOrder: true },
        },
        company: { select: { city: true } },
      },
    });
    if (!source) throw this.notFound();
    await this.entitlements.assertCanAddProduct(companyId);

    const { images, specs, company, ...fields } = source;
    const name = `${fields.name.slice(0, 133)} (copy)`;
    const product = await this.prisma.product.create({
      data: {
        ...fields,
        name,
        companyId,
        slug: await this.freeSlug(name, company.city),
        status: ProductStatus.DRAFT,
        images: { create: images },
        specs: { create: specs },
      },
      select: detailSelect,
    });
    return toDetail(product);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const companyId = this.companies.requireCompany(user);
    const product = await this.prisma.product.findFirst({
      where: { id, companyId },
      select: { images: { select: { publicId: true } } },
    });
    if (!product) throw this.notFound();
    // Enquiries keep their history (productId is set to null); images and specs cascade.
    await this.prisma.product.delete({ where: { id } });
    await this.cleanupUnreferenced(product.images.map((image) => image.publicId));
  }

  /* ───────────── helpers ───────────── */

  /** Deletes Cloudinary assets no other product still uses (duplicates share images). */
  private async cleanupUnreferenced(publicIds: (string | null)[]): Promise<void> {
    const ids = [...new Set(publicIds.filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return;
    const stillUsed = await this.prisma.productImage.findMany({
      where: { publicId: { in: ids } },
      select: { publicId: true },
    });
    const used = new Set(stillUsed.map((row) => row.publicId));
    await this.media.cleanup(ids.filter((id) => !used.has(id)));
  }

  private assertOwnedImages(user: AuthUser, images: ImageInput[], existingUrls: Set<string>) {
    const foreign = images.find(
      (image) => !existingUrls.has(image.url) && !this.media.isOwnedUpload(user, image),
    );
    if (foreign) {
      throw new AppException(
        ERROR_CODES.MEDIA_FORBIDDEN,
        'Upload product images through Digimart 360 first.',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private async assertSelectableCategory(categoryId: string): Promise<void> {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, isActive: true },
      select: { _count: { select: { children: { where: { isActive: true } } } } },
    });
    if (!category || category._count.children > 0) {
      throw new AppException(
        ERROR_CODES.CATEGORY_NOT_SELECTABLE,
        'Choose a subcategory for this product.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'categoryId', message: 'Choose a subcategory' }],
      );
    }
  }

  /** "hdpe-granules-ahmedabad" (like the seed), with a random suffix when taken. Never changes. */
  private async freeSlug(name: string, city: string): Promise<string> {
    const base = `${slugify(name, 70) || 'product'}-${slugify(city, 20)}`.replace(/-+$/, '');
    const exists = await this.prisma.product.findUnique({
      where: { slug: base },
      select: { id: true },
    });
    return exists ? `${base}-${randomBytes(3).toString('hex')}` : base;
  }

  private notFound() {
    return new AppException(
      ERROR_CODES.PRODUCT_NOT_FOUND,
      'Product not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}
