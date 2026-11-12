import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  createReviewSchema,
  type ProductCard,
  type ProductDetail,
  productDetailSchema,
  productListQuerySchema,
  productListSchema,
  type ProductListQuery,
  type Review,
  reviewListQuerySchema,
  reviewListSchema,
  reviewSchema,
  type SimilarProducts,
  similarProductsSchema,
} from '@digimart/shared';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser, type ClientContext } from '../auth/auth.types';
import { Client, CurrentUser, Public } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { ReviewsService } from '../reviews/reviews.service';
import { ProductsService } from './products.service';

const similarQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(20).default(8) });

@ApiTags('catalog')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly reviews: ReviewsService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    operationId: 'listProducts',
    summary: 'List and filter active products',
    description:
      'Same engine as GET /search?type=products, without facets. `category` is a slug and includes subcategories.',
  })
  @ApiZodQuery(productListQuerySchema)
  @ApiOkEnvelope({ name: 'ProductList', schema: productListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 400, description: 'VALIDATION_FAILED / INVALID_CURSOR' })
  async list(
    @Query(new ZodValidationPipe(productListQuerySchema)) query: ProductListQuery,
  ): Promise<Envelope<ProductCard[]>> {
    const page = resolvePage(query);
    const result = await this.products.list(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Public()
  @Get(':slug')
  @ApiOperation({
    operationId: 'getProduct',
    summary: 'Product detail',
    description:
      'Gallery, specifications, rating breakdown and the seller card. Seller contacts are masked.',
  })
  @ApiOkEnvelope({ name: 'ProductDetail', schema: productDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'PRODUCT_NOT_FOUND' })
  detail(@Param('slug') slug: string): Promise<ProductDetail> {
    return this.products.detail(slug);
  }

  @Public()
  @Get(':id/similar')
  @ApiOperation({
    operationId: 'getSimilarProducts',
    summary: 'Similar products and more from this seller',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 20, default: 8 },
  })
  @ApiOkEnvelope({ name: 'SimilarProducts', schema: similarProductsSchema })
  @ApiErrorResponses({ status: 404, description: 'PRODUCT_NOT_FOUND' })
  similar(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(similarQuerySchema)) query: z.output<typeof similarQuerySchema>,
  ): Promise<SimilarProducts> {
    return this.products.similar(id, query.limit);
  }

  @Public()
  @Post(':id/views')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'recordProductView',
    summary: 'Count a product view',
    description:
      'Sent by the client when the product page is shown. Counted once per visitor per 30 minutes.',
  })
  @ApiNoContentResponse({ description: 'Recorded (or deduplicated)' })
  async view(
    @Param('id') id: string,
    @Client() client: ClientContext,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<void> {
    await this.products.recordView(id, { ...client, userId: user?.id });
  }

  @Public()
  @Get(':id/reviews')
  @ApiOperation({
    operationId: 'listProductReviews',
    summary: 'Reviews of a product, newest first',
  })
  @ApiZodQuery(reviewListQuerySchema)
  @ApiOkEnvelope({ name: 'ReviewList', schema: reviewListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 404, description: 'PRODUCT_NOT_FOUND' })
  async listReviews(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(reviewListQuerySchema))
    query: z.output<typeof reviewListQuerySchema>,
  ): Promise<Envelope<Review[]>> {
    const product = await this.products.findPublic(id);
    const page = resolvePage(query);
    const result = await this.reviews.forProduct(product.id, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Post(':id/reviews')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth('accessToken')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createProductReview',
    summary: 'Write a review',
    description: 'One review per user per product. Sellers cannot review their own products.',
  })
  @ApiZodBody('CreateReviewInput', createReviewSchema)
  @ApiOkEnvelope({ name: 'Review', schema: reviewSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 401, description: 'UNAUTHENTICATED' },
    { status: 403, description: 'CANNOT_REVIEW_OWN_PRODUCT' },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
    { status: 409, description: 'REVIEW_ALREADY_EXISTS' },
  )
  async createReview(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createReviewSchema)) body: z.output<typeof createReviewSchema>,
  ): Promise<Review> {
    const product = await this.products.findPublic(id);
    return this.reviews.create(product, { id: user.id, companyId: user.companyId }, body);
  }
}
