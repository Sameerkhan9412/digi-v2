import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type SavedIds,
  type SavedItem,
  type SavedType,
  SELLER_RULES,
} from '@digimart/shared';
import { CompanyStatus, Prisma, ProductStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { CardsService } from '../search/cards.service';

/** Saved items list only what is still public: live products of approved sellers. */
const visible = (type: SavedType): Prisma.SavedItemWhereInput =>
  type === 'products'
    ? {
        product: {
          is: { status: ProductStatus.ACTIVE, company: { status: CompanyStatus.APPROVED } },
        },
      }
    : { company: { is: { status: CompanyStatus.APPROVED } } };

/** Buyer "Saved products and suppliers" (`SavedItem`). Saving is idempotent. */
@Injectable()
export class SavedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cards: CardsService,
  ) {}

  async list(
    userId: string,
    type: SavedType,
    page: PageRequest,
  ): Promise<{ items: SavedItem[]; total: number }> {
    const where: Prisma.SavedItemWhereInput = { userId, ...visible(type) };
    const [rows, total] = await Promise.all([
      this.prisma.savedItem.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: { id: true, createdAt: true, productId: true, companyId: true },
      }),
      this.prisma.savedItem.count({ where }),
    ]);

    const productIds = rows.flatMap((row) => (row.productId ? [row.productId] : []));
    const companyIds = rows.flatMap((row) => (row.companyId ? [row.companyId] : []));
    const [products, companies] = await Promise.all([
      this.cards.products(productIds),
      this.cards.companies(companyIds),
    ]);
    const productById = new Map(products.map((card) => [card.id, card]));
    const companyById = new Map(companies.map((card) => [card.id, card]));

    return {
      items: rows.map((row) => ({
        id: row.id,
        savedAt: row.createdAt.toISOString(),
        product: row.productId ? (productById.get(row.productId) ?? null) : null,
        company: row.companyId ? (companyById.get(row.companyId) ?? null) : null,
      })),
      total,
    };
  }

  async ids(userId: string): Promise<SavedIds> {
    const rows = await this.prisma.savedItem.findMany({
      where: { userId },
      take: SELLER_RULES.MAX_SAVED_ITEMS,
      select: { productId: true, companyId: true },
    });
    return {
      productIds: rows.flatMap((row) => (row.productId ? [row.productId] : [])),
      companyIds: rows.flatMap((row) => (row.companyId ? [row.companyId] : [])),
    };
  }

  async save(userId: string, type: SavedType, targetId: string): Promise<void> {
    const key = type === 'products' ? 'productId' : 'companyId';
    const existing = await this.prisma.savedItem.findFirst({
      where: { userId, [key]: targetId },
      select: { id: true },
    });
    if (existing) return;

    const exists =
      type === 'products'
        ? await this.prisma.product.count({
            where: {
              id: targetId,
              status: ProductStatus.ACTIVE,
              company: { status: CompanyStatus.APPROVED },
            },
          })
        : await this.prisma.company.count({
            where: { id: targetId, status: CompanyStatus.APPROVED },
          });
    if (!exists) {
      throw type === 'products'
        ? new AppException(
            ERROR_CODES.PRODUCT_NOT_FOUND,
            'Product not found.',
            HttpStatus.NOT_FOUND,
          )
        : new AppException(
            ERROR_CODES.COMPANY_NOT_FOUND,
            'Supplier not found.',
            HttpStatus.NOT_FOUND,
          );
    }

    const count = await this.prisma.savedItem.count({ where: { userId } });
    if (count >= SELLER_RULES.MAX_SAVED_ITEMS) {
      throw new AppException(
        ERROR_CODES.SAVED_LIMIT_REACHED,
        `You can save up to ${SELLER_RULES.MAX_SAVED_ITEMS} items. Remove some first.`,
        HttpStatus.CONFLICT,
      );
    }

    try {
      await this.prisma.savedItem.create({ data: { userId, [key]: targetId } });
    } catch (error) {
      // A parallel request saved it first: still a success.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        throw error;
      }
    }
  }

  async unsave(userId: string, type: SavedType, targetId: string): Promise<void> {
    await this.prisma.savedItem.deleteMany({
      where: {
        userId,
        ...(type === 'products' ? { productId: targetId } : { companyId: targetId }),
      },
    });
  }
}
