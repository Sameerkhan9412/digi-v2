import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  type CompanyCard,
  companyListQuerySchema,
  companyListSchema,
  type CompanyListQuery,
  type CompanyProductsQuery,
  companyProductsQuerySchema,
  type CompanyProfile,
  companyProfileSchema,
  type ProductCard,
  productListSchema,
  type Review,
  reviewListQuerySchema,
  reviewListSchema,
} from '@digimart/shared';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { type AuthUser, type ClientContext } from '../auth/auth.types';
import { Client, CurrentUser, Public } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { ReviewsService } from '../reviews/reviews.service';
import { CompaniesService } from './companies.service';

@ApiTags('companies')
@Controller('companies')
export class CompaniesController {
  constructor(
    private readonly companies: CompaniesService,
    private readonly reviews: ReviewsService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    operationId: 'listCompanies',
    summary: 'List and filter suppliers',
    description: 'Approved companies. `exporter=true&exportCountry=UAE` powers /exporters.',
  })
  @ApiZodQuery(companyListQuerySchema)
  @ApiOkEnvelope({ name: 'CompanyList', schema: companyListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 400, description: 'VALIDATION_FAILED / INVALID_CURSOR' })
  async list(
    @Query(new ZodValidationPipe(companyListQuerySchema)) query: CompanyListQuery,
  ): Promise<Envelope<CompanyCard[]>> {
    const page = resolvePage(query);
    const result = await this.companies.list(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Public()
  @Get(':slug')
  @ApiOperation({
    operationId: 'getCompany',
    summary: 'Company profile',
    description: 'Contacts are masked; PAN is never exposed.',
  })
  @ApiOkEnvelope({ name: 'CompanyProfile', schema: companyProfileSchema })
  @ApiErrorResponses({ status: 404, description: 'COMPANY_NOT_FOUND' })
  profile(@Param('slug') slug: string): Promise<CompanyProfile> {
    return this.companies.profile(slug);
  }

  @Public()
  @Post(':slug/views')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'recordCompanyView',
    summary: 'Count a company profile view',
    description:
      'Sent by the client when the company profile is shown. Counted once per visitor per 30 minutes, for seller analytics.',
  })
  @ApiNoContentResponse({ description: 'Recorded (or deduplicated)' })
  async view(
    @Param('slug') slug: string,
    @Client() client: ClientContext,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<void> {
    await this.companies.recordView(slug, { ...client, userId: user?.id });
  }

  @Public()
  @Get(':slug/products')
  @ApiOperation({ operationId: 'listCompanyProducts', summary: "A company's active products" })
  @ApiZodQuery(companyProductsQuerySchema)
  @ApiOkEnvelope({ name: 'ProductList', schema: productListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 404, description: 'COMPANY_NOT_FOUND' })
  async products(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(companyProductsQuerySchema)) query: CompanyProductsQuery,
  ): Promise<Envelope<ProductCard[]>> {
    const page = resolvePage(query);
    const result = await this.companies.products(slug, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Public()
  @Get(':slug/reviews')
  @ApiOperation({
    operationId: 'listCompanyReviews',
    summary: "Reviews across a company's products",
  })
  @ApiZodQuery(reviewListQuerySchema)
  @ApiOkEnvelope({ name: 'ReviewList', schema: reviewListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 404, description: 'COMPANY_NOT_FOUND' })
  async reviewsOf(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(reviewListQuerySchema))
    query: z.output<typeof reviewListQuerySchema>,
  ): Promise<Envelope<Review[]>> {
    const companyId = await this.companies.idBySlug(slug);
    const page = resolvePage(query);
    const result = await this.reviews.forCompany(companyId, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }
}
