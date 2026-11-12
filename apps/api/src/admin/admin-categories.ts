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
  type AdminCategory,
  adminCategorySchema,
  createCategorySchema,
  ERROR_CODES,
  reorderCategoriesSchema,
  slugify,
  updateCategorySchema,
} from '@digimart/shared';
import { ApiNoContentResponse, ApiOperation } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { CategoriesService } from '../catalog/categories.service';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { toImageOrNull } from '../common/media/images';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { specLabels } from '../seller/seller-products.service';
import { AdminController } from './admin.guard';
import { sortOrderAt } from './admin-rules';
import { AuditService } from './audit.service';

type CreateCategory = z.output<typeof createCategorySchema>;
type UpdateCategory = z.output<typeof updateCategorySchema>;
type Reorder = z.output<typeof reorderCategoriesSchema>;

/** The whole tree in one response: categories are a bounded, admin-curated list. */
const MAX_CATEGORIES = 2000;

const select = {
  id: true,
  name: true,
  slug: true,
  parentId: true,
  description: true,
  seoIntro: true,
  image: true,
  icon: true,
  isTrending: true,
  isActive: true,
  sortOrder: true,
  specTemplate: true,
  updatedAt: true,
  _count: { select: { products: true, children: true } },
} satisfies Prisma.CategorySelect;

type CategoryRecord = Prisma.CategoryGetPayload<{ select: typeof select }>;

function toCategory(row: CategoryRecord): AdminCategory {
  const { _count, image, specTemplate, updatedAt, ...rest } = row;
  return {
    ...rest,
    image: toImageOrNull(image, row.name),
    specTemplate: specLabels(specTemplate),
    productCount: _count.products,
    childCount: _count.children,
    updatedAt: updatedAt.toISOString(),
  };
}

const inUse = (message: string) =>
  new AppException(ERROR_CODES.CATEGORY_IN_USE, message, HttpStatus.CONFLICT);

const invalidField = (path: string, message: string) =>
  new AppException(
    ERROR_CODES.VALIDATION_FAILED,
    'Some fields are invalid.',
    HttpStatus.BAD_REQUEST,
    [{ path, message }],
  );

/**
 * Category tree editor (ADR-0012). The tree has two levels: top-level categories and their
 * subcategories. Products live in subcategories (or in top-level categories without children).
 */
@Injectable()
export class AdminCategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly categories: CategoriesService,
    private readonly cms: CmsService,
  ) {}

  async list(): Promise<AdminCategory[]> {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      take: MAX_CATEGORIES,
      select,
    });
    return rows.map(toCategory);
  }

  async create(admin: AuthUser, input: CreateCategory): Promise<AdminCategory> {
    await this.assertParent(null, input.parentId);
    this.assertCmsImage(input.image, null);
    const slug = input.slug ?? (await this.freeSlug(input.name));
    if (input.slug) await this.assertSlugFree(input.slug, null);

    const last = await this.prisma.category.aggregate({
      where: { parentId: input.parentId },
      _max: { sortOrder: true },
    });
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.category.create({
        data: {
          name: input.name,
          slug,
          parentId: input.parentId,
          description: input.description ?? null,
          seoIntro: input.seoIntro ?? null,
          image: input.image?.url ?? null,
          icon: input.icon ?? null,
          isTrending: input.isTrending,
          isActive: input.isActive,
          specTemplate: input.specTemplate,
          sortOrder: (last._max.sortOrder ?? 0) + 10,
        },
        select,
      });
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'category.create',
          entityType: 'category',
          entityId: row.id,
          summary: `Created category ${row.name}`,
        },
        tx,
      );
      return row;
    });
    await this.invalidate();
    return toCategory(created);
  }

  async update(admin: AuthUser, id: string, input: UpdateCategory): Promise<AdminCategory> {
    const current = await this.prisma.category.findUnique({
      where: { id },
      select: { name: true, slug: true, parentId: true, image: true },
    });
    if (!current) throw this.notFound();
    if (input.parentId !== undefined && input.parentId !== current.parentId) {
      await this.assertParent(id, input.parentId);
    }
    if (input.slug !== undefined && input.slug !== current.slug) {
      await this.assertSlugFree(input.slug, id);
    }
    this.assertCmsImage(input.image, current.image);

    const { image, ...fields } = input;
    const data: Prisma.CategoryUncheckedUpdateInput = { ...fields };
    if (image !== undefined) data.image = image?.url ?? null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.category.update({ where: { id }, data, select });
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'category.update',
          entityType: 'category',
          entityId: id,
          summary: `Edited category ${row.name}`,
          metadata: {
            fields: Object.keys(input).filter(
              (key) => input[key as keyof UpdateCategory] !== undefined,
            ),
            ...(input.slug && input.slug !== current.slug ? { previousSlug: current.slug } : {}),
          },
        },
        tx,
      );
      return row;
    });

    if (image !== undefined && current.image && current.image !== updated.image) {
      await this.media.cleanup([this.media.publicIdFromUrl(current.image)]);
    }
    await this.invalidate();
    return toCategory(updated);
  }

  async remove(admin: AuthUser, id: string): Promise<void> {
    const current = await this.prisma.category.findUnique({ where: { id }, select });
    if (!current) throw this.notFound();
    if (current._count.children > 0) {
      throw inUse('Move or delete its subcategories first.');
    }
    if (current._count.products > 0) {
      throw inUse(
        `${current._count.products} product(s) use this category. Hide it instead (turn off Active).`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // Buy leads in this category keep existing without one (onDelete: SetNull).
      await tx.category.delete({ where: { id } });
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'category.delete',
          entityType: 'category',
          entityId: id,
          summary: `Deleted category ${current.name}`,
          metadata: { slug: current.slug },
        },
        tx,
      );
    });
    if (current.image) await this.media.cleanup([this.media.publicIdFromUrl(current.image)]);
    await this.invalidate();
  }

  async reorder(admin: AuthUser, input: Reorder): Promise<AdminCategory[]> {
    const siblings = await this.prisma.category.findMany({
      where: { parentId: input.parentId },
      select: { id: true },
    });
    const ids = new Set(siblings.map((row) => row.id));
    if (ids.size !== input.ids.length || input.ids.some((id) => !ids.has(id))) {
      throw invalidField('ids', 'Send every category under this parent exactly once');
    }
    await this.prisma.$transaction([
      ...input.ids.map((id, index) =>
        this.prisma.category.update({ where: { id }, data: { sortOrder: sortOrderAt(index) } }),
      ),
      this.prisma.adminAuditLog.create({
        data: {
          actorId: admin.id,
          action: 'category.reorder',
          entityType: 'category',
          entityId: input.parentId ?? 'root',
          summary: input.parentId ? 'Reordered subcategories' : 'Reordered top-level categories',
        },
      }),
    ]);
    await this.invalidate();
    return this.list();
  }

  /* ───────────── helpers ───────────── */

  private async invalidate(): Promise<void> {
    await Promise.all([this.categories.invalidate(), this.cms.invalidateHome()]);
  }

  /** Two-level tree: a parent must be top-level, and a category with children stays top-level. */
  private async assertParent(id: string | null, parentId: string | null): Promise<void> {
    if (parentId === null) return;
    if (parentId === id) throw invalidField('parentId', 'A category cannot be its own parent');
    const parent = await this.prisma.category.findUnique({
      where: { id: parentId },
      select: { parentId: true, _count: { select: { products: true } } },
    });
    if (!parent) throw invalidField('parentId', 'Unknown parent category');
    if (parent.parentId !== null) {
      throw invalidField('parentId', 'Choose a top-level category as the parent');
    }
    if (parent._count.products > 0) {
      throw inUse('The parent has products of its own. Move them into a subcategory first.');
    }
    if (id) {
      const children = await this.prisma.category.count({ where: { parentId: id } });
      if (children > 0) {
        throw invalidField('parentId', 'A category with subcategories must stay top-level');
      }
    }
  }

  private assertCmsImage(
    image: { url: string; publicId: string } | null | undefined,
    currentUrl: string | null,
  ): void {
    if (image && image.url !== currentUrl && !this.media.isCmsUpload(image)) {
      throw new AppException(
        ERROR_CODES.MEDIA_FORBIDDEN,
        'Upload the image through the admin panel first.',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private async assertSlugFree(slug: string, id: string | null): Promise<void> {
    const taken = await this.prisma.category.findUnique({ where: { slug }, select: { id: true } });
    if (taken && taken.id !== id) {
      throw new AppException(
        ERROR_CODES.SLUG_TAKEN,
        'That URL is already used.',
        HttpStatus.CONFLICT,
        [{ path: 'slug', message: 'Another category uses this slug' }],
      );
    }
  }

  private async freeSlug(name: string): Promise<string> {
    const base = slugify(name, 60) || 'category';
    for (let n = 1; n < 50; n += 1) {
      const slug = n === 1 ? base : `${base}-${n}`;
      const taken = await this.prisma.category.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!taken) return slug;
    }
    throw new AppException(ERROR_CODES.SLUG_TAKEN, 'Choose a different name.', HttpStatus.CONFLICT);
  }

  private notFound() {
    return new AppException(
      ERROR_CODES.CATEGORY_NOT_FOUND,
      'Category not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}

const categoryListSchema = z.array(adminCategorySchema);

@AdminController('admin')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: AdminCategoriesService) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminCategories',
    summary: 'Every category (active or hidden) as a flat list; build the tree from parentId',
  })
  @ApiOkEnvelope({ name: 'AdminCategoryList', schema: categoryListSchema })
  list(): Promise<AdminCategory[]> {
    return this.categories.list();
  }

  @Post()
  @ApiOperation({
    operationId: 'createAdminCategory',
    summary: 'Add a category or subcategory',
    description:
      'Upload the image first with `POST /media/sign` (purpose "cms"). The slug is generated from the name when omitted. New categories go to the end of their level.',
  })
  @ApiZodBody('CreateCategoryInput', createCategorySchema)
  @ApiOkEnvelope({ name: 'AdminCategory', schema: adminCategorySchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 409, description: 'SLUG_TAKEN / CATEGORY_IN_USE' },
  )
  create(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(createCategorySchema)) body: CreateCategory,
  ): Promise<AdminCategory> {
    return this.categories.create(admin, body);
  }

  @Post('reorder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'reorderAdminCategories',
    summary: 'Set the order of the categories under one parent (null = top level)',
  })
  @ApiZodBody('ReorderCategoriesInput', reorderCategoriesSchema)
  @ApiOkEnvelope({ name: 'AdminCategoryList', schema: categoryListSchema })
  reorder(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(reorderCategoriesSchema)) body: Reorder,
  ): Promise<AdminCategory[]> {
    return this.categories.reorder(admin, body);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateAdminCategory',
    summary: 'Edit a category: name, slug, parent, image, trending, active, spec template',
    description: 'Changing the slug changes the public URL. `image: null` removes the image.',
  })
  @ApiZodBody('UpdateCategoryInput', updateCategorySchema)
  @ApiOkEnvelope({ name: 'AdminCategory', schema: adminCategorySchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 404, description: 'CATEGORY_NOT_FOUND' },
    { status: 409, description: 'SLUG_TAKEN / CATEGORY_IN_USE' },
  )
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCategorySchema)) body: UpdateCategory,
  ): Promise<AdminCategory> {
    return this.categories.update(admin, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'deleteAdminCategory',
    summary: 'Delete an empty category (no subcategories, no products)',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses(
    { status: 404, description: 'CATEGORY_NOT_FOUND' },
    { status: 409, description: 'CATEGORY_IN_USE' },
  )
  async remove(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<void> {
    await this.categories.remove(admin, id);
  }
}
