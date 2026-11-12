import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { type CategoryDetail, type CategoryTree, ERROR_CODES } from '@digimart/shared';
import { CompanyStatus, ProductStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { toImageOrNull } from '../common/media/images';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const TREE_CACHE_KEY = 'cache:categories:tree:v1';
const TREE_TTL_SECONDS = 300;

const nodeSelect = {
  id: true,
  name: true,
  slug: true,
  icon: true,
  image: true,
  isTrending: true,
} as const;

/** Category tree (two levels), cached in Redis for 5 minutes. Admin edits will bust the cache (Phase 2). */
@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async tree(): Promise<CategoryTree> {
    const cached = await this.redis.client.get(TREE_CACHE_KEY).catch(() => null);
    if (cached) return JSON.parse(cached) as CategoryTree;

    const roots = await this.prisma.category.findMany({
      where: { parentId: null, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        ...nodeSelect,
        children: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: nodeSelect,
        },
      },
    });

    await this.redis.client
      .set(TREE_CACHE_KEY, JSON.stringify(roots), 'EX', TREE_TTL_SECONDS)
      .catch((error: Error) => this.logger.debug(`category cache write skipped: ${error.message}`));
    return roots;
  }

  async invalidate(): Promise<void> {
    await this.redis.client.del(TREE_CACHE_KEY).catch(() => undefined);
  }

  /** Active products per category id, for the given ids (approved sellers only). */
  private async productCounts(categoryIds: string[]): Promise<Map<string, number>> {
    if (categoryIds.length === 0) return new Map();
    const rows = await this.prisma.product.groupBy({
      by: ['categoryId'],
      where: {
        categoryId: { in: categoryIds },
        status: ProductStatus.ACTIVE,
        company: { status: CompanyStatus.APPROVED },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.categoryId, row._count._all]));
  }

  async detail(slug: string): Promise<CategoryDetail> {
    const category = await this.prisma.category.findFirst({
      where: { slug, isActive: true },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        seoIntro: true,
        image: true,
        icon: true,
        specTemplate: true,
        parent: { select: { name: true, slug: true } },
        children: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, name: true, slug: true },
        },
      },
    });
    if (!category) {
      throw new AppException(
        ERROR_CODES.CATEGORY_NOT_FOUND,
        'Category not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const counts = await this.productCounts([category.id, ...category.children.map((c) => c.id)]);
    const children = category.children.map((child) => ({
      ...child,
      productCount: counts.get(child.id) ?? 0,
    }));
    const productCount = [...counts.values()].reduce((sum, n) => sum + n, 0);
    const specTemplate = Array.isArray(category.specTemplate)
      ? category.specTemplate.filter((label): label is string => typeof label === 'string')
      : [];
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      seoIntro: category.seoIntro,
      image: toImageOrNull(category.image, category.name),
      icon: category.icon,
      specTemplate,
      parent: category.parent,
      breadcrumb: [
        ...(category.parent ? [category.parent] : []),
        { name: category.name, slug: category.slug },
      ],
      children,
      productCount,
    };
  }

  /** Categories flagged `isTrending` (any level), for the homepage grid. */
  async trending(limit = 12) {
    const rows = await this.prisma.category.findMany({
      where: { isTrending: true, isActive: true },
      orderBy: [{ parentId: { sort: 'asc', nulls: 'first' } }, { sortOrder: 'asc' }],
      take: limit,
      select: { id: true, name: true, slug: true, image: true, icon: true },
    });
    return rows.map((row) => ({ ...row, image: toImageOrNull(row.image, row.name) }));
  }

  /** Top-level categories with up to 8 subcategory links, for "Browse by category". */
  async browse() {
    const rows = await this.prisma.category.findMany({
      where: { parentId: null, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        image: true,
        icon: true,
        children: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          take: 8,
          select: { name: true, slug: true },
        },
      },
    });
    return rows.map((row) => ({ ...row, image: toImageOrNull(row.image, row.name) }));
  }
}
