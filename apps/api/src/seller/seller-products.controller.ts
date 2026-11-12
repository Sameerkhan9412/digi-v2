import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createProductSchema,
  featureProductSchema,
  type SellerCategoryOption,
  sellerCategoryOptionSchema,
  type SellerProductDetail,
  sellerProductDetailSchema,
  sellerProductQuerySchema,
  type SellerProductRow,
  sellerProductRowSchema,
  updateProductSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { SellerProductsService } from './seller-products.service';

const rowListSchema = z.array(sellerProductRowSchema);
const categoryListSchema = z.array(sellerCategoryOptionSchema);

@ApiTags('seller')
@ApiBearerAuth('accessToken')
@Roles('SELLER')
@Controller('seller')
export class SellerProductsController {
  constructor(private readonly products: SellerProductsService) {}

  @Get('categories')
  @ApiOperation({
    operationId: 'listSellerCategories',
    summary: 'Categories a product can be listed in (subcategories, with suggested spec labels)',
  })
  @ApiOkEnvelope({ name: 'SellerCategoryOptionList', schema: categoryListSchema })
  categories(): Promise<SellerCategoryOption[]> {
    return this.products.categories();
  }

  @Get('products')
  @ApiOperation({ operationId: 'listSellerProducts', summary: 'My products (all statuses)' })
  @ApiZodQuery(sellerProductQuerySchema)
  @ApiOkEnvelope({ name: 'SellerProductRowList', schema: rowListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(sellerProductQuerySchema))
    query: z.output<typeof sellerProductQuerySchema>,
  ): Promise<Envelope<SellerProductRow[]>> {
    const page = resolvePage(query);
    const result = await this.products.list(user, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Post('products')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createSellerProduct',
    summary: 'Add a product or service',
    description:
      'Upload images first with `POST /media/sign` (purpose "product"). `publish: false` saves a draft; `publish: true` puts it live (it shows in the marketplace once the company is approved). The slug is generated once and never changes.',
  })
  @ApiZodBody('CreateProductInput', createProductSchema)
  @ApiOkEnvelope(
    { name: 'SellerProductDetail', schema: sellerProductDetailSchema },
    { status: 201 },
  )
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED / CATEGORY_NOT_SELECTABLE' },
    { status: 403, description: 'COMPANY_REQUIRED / MEDIA_FORBIDDEN / PRODUCT_LIMIT_REACHED' },
  )
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createProductSchema)) body: z.output<typeof createProductSchema>,
  ): Promise<SellerProductDetail> {
    return this.products.create(user, body);
  }

  @Get('products/:id')
  @ApiOperation({ operationId: 'getSellerProduct', summary: 'One of my products (edit form)' })
  @ApiOkEnvelope({ name: 'SellerProductDetail', schema: sellerProductDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'PRODUCT_NOT_FOUND' })
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<SellerProductDetail> {
    return this.products.detail(user, id);
  }

  @Patch('products/:id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'updateSellerProduct',
    summary: 'Edit, publish or unpublish a product',
    description:
      '`images` and `specs` replace the whole list when sent. `publish: true` makes it live again, except after a moderation rejection, when it goes back to review (PENDING). `publish: false` turns it into a draft.',
  })
  @ApiZodBody('UpdateProductInput', updateProductSchema)
  @ApiOkEnvelope({ name: 'SellerProductDetail', schema: sellerProductDetailSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED / CATEGORY_NOT_SELECTABLE' },
    { status: 403, description: 'MEDIA_FORBIDDEN' },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
  )
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: z.output<typeof updateProductSchema>,
  ): Promise<SellerProductDetail> {
    return this.products.update(user, id, body);
  }

  @Post('products/:id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'duplicateSellerProduct',
    summary: 'Copy a product as a new draft',
  })
  @ApiOkEnvelope(
    { name: 'SellerProductDetail', schema: sellerProductDetailSchema },
    { status: 201 },
  )
  @ApiErrorResponses(
    { status: 403, description: 'PRODUCT_LIMIT_REACHED' },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
  )
  duplicate(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<SellerProductDetail> {
    return this.products.duplicate(user, id);
  }

  @Post('products/:id/feature')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'featureSellerProduct',
    summary: 'Feature a live product on the homepage (uses a plan slot), or stop featuring it',
  })
  @ApiZodBody('FeatureProductInput', featureProductSchema)
  @ApiOkEnvelope({ name: 'SellerProductDetail', schema: sellerProductDetailSchema })
  @ApiErrorResponses(
    { status: 403, description: 'FEATURED_LIMIT_REACHED' },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
    { status: 409, description: 'INVALID_STATUS_TRANSITION (not live)' },
  )
  feature(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(featureProductSchema)) body: z.output<typeof featureProductSchema>,
  ): Promise<SellerProductDetail> {
    return this.products.setFeatured(user, id, body.featured);
  }

  @Delete('products/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'deleteSellerProduct',
    summary: 'Delete a product (its images are removed from Cloudinary in the background)',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses({ status: 404, description: 'PRODUCT_NOT_FOUND' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.products.remove(user, id);
  }
}
