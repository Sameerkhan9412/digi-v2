import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CreateReviewInput,
  ERROR_CODES,
  type RatingBreakdown,
  type RatingSummary,
  type Review,
} from '@digimart/shared';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { shortName } from '../common/mask';
import { type PageRequest } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

const reviewSelect = {
  id: true,
  rating: true,
  title: true,
  comment: true,
  createdAt: true,
  user: { select: { name: true } },
  product: { select: { name: true, slug: true } },
} satisfies Prisma.ReviewSelect;

type ReviewRow = Prisma.ReviewGetPayload<{ select: typeof reviewSelect }>;

function toReview(row: ReviewRow, withProduct: boolean): Review {
  return {
    id: row.id,
    rating: row.rating,
    title: row.title,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    authorName: shortName(row.user.name),
    product: withProduct ? row.product : null,
  };
}

/** Reviews: one per user per product, hidden ones excluded everywhere public. */
@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async breakdown(productId: string): Promise<RatingBreakdown> {
    const rows = await this.prisma.review.groupBy({
      by: ['rating'],
      where: { productId, isHidden: false },
      _count: { _all: true },
    });
    const breakdown = [0, 0, 0, 0, 0];
    let count = 0;
    let sum = 0;
    for (const row of rows) {
      if (row.rating >= 1 && row.rating <= 5) {
        breakdown[row.rating - 1] = row._count._all;
        count += row._count._all;
        sum += row.rating * row._count._all;
      }
    }
    return { average: count ? Math.round((sum / count) * 10) / 10 : 0, count, breakdown };
  }

  async companySummary(companyId: string): Promise<RatingSummary> {
    const result = await this.prisma.review.aggregate({
      where: { isHidden: false, product: { companyId } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    return { average: Math.round((result._avg.rating ?? 0) * 10) / 10, count: result._count._all };
  }

  async forProduct(
    productId: string,
    page: PageRequest,
  ): Promise<{ items: Review[]; total: number }> {
    const where = { productId, isHidden: false };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: page.offset,
        take: page.limit,
        select: reviewSelect,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map((row) => toReview(row, false)), total };
  }

  async forCompany(
    companyId: string,
    page: PageRequest,
  ): Promise<{ items: Review[]; total: number }> {
    const where = { isHidden: false, product: { companyId } };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: page.offset,
        take: page.limit,
        select: reviewSelect,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map((row) => toReview(row, true)), total };
  }

  /**
   * @param product the target product and its seller (resolved by the catalog module)
   * @param author  the signed-in user and their own company, from the access token
   */
  async create(
    product: { id: string; companyId: string },
    author: { id: string; companyId: string | null },
    input: Required<Pick<CreateReviewInput, 'rating' | 'comment'>> & { title?: string },
  ): Promise<Review> {
    if (author.companyId && author.companyId === product.companyId) {
      throw new AppException(
        ERROR_CODES.CANNOT_REVIEW_OWN_PRODUCT,
        'You cannot review your own product.',
        HttpStatus.FORBIDDEN,
      );
    }
    try {
      const row = await this.prisma.review.create({
        data: {
          productId: product.id,
          userId: author.id,
          rating: input.rating,
          title: input.title ?? null,
          comment: input.comment,
        },
        select: reviewSelect,
      });
      return toReview(row, false);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException(
          ERROR_CODES.REVIEW_ALREADY_EXISTS,
          'You have already reviewed this product.',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }
}
