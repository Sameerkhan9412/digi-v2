import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  createCompanySchema,
  type OnboardingResult,
  onboardingResultSchema,
  type SellerCompany,
  sellerCompanySchema,
  type SellerOverview,
  sellerOverviewSchema,
  updateCompanySchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { SellerCompanyService } from './seller-company.service';
import { SellerOverviewService } from './seller-overview.service';

@ApiTags('seller')
@ApiBearerAuth('accessToken')
@Controller('seller')
export class SellerCompanyController {
  constructor(
    private readonly companies: SellerCompanyService,
    private readonly overviews: SellerOverviewService,
  ) {}

  @Post('company')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'onboardSeller',
    summary: 'Seller onboarding: create my company',
    description:
      'Any signed-in user can become a seller (one company per account). The company starts PENDING: seller tools work at once, and the public profile appears after admin approval. The response carries a new access token with the SELLER role and company id; keep using the existing refresh token. Upload the logo and banner afterwards with `PATCH /seller/company`.',
  })
  @ApiZodBody('CreateCompanyInput', createCompanySchema)
  @ApiOkEnvelope({ name: 'OnboardingResult', schema: onboardingResultSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 401, description: 'UNAUTHENTICATED' },
    { status: 409, description: 'COMPANY_ALREADY_EXISTS' },
  )
  onboard(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createCompanySchema)) body: z.output<typeof createCompanySchema>,
  ): Promise<OnboardingResult> {
    return this.companies.onboard(user, body);
  }

  @Get('company')
  @Roles('SELLER')
  @ApiOperation({
    operationId: 'getSellerCompany',
    summary: 'My company profile (all fields, with completeness)',
  })
  @ApiOkEnvelope({ name: 'SellerCompany', schema: sellerCompanySchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  get(@CurrentUser() user: AuthUser): Promise<SellerCompany> {
    return this.companies.get(user);
  }

  @Patch('company')
  @Roles('SELLER')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'updateSellerCompany',
    summary: 'Update my company profile',
    description:
      'Send only the fields that change; `null` or an empty string clears an optional field. `logo` and `banner` must be uploaded with `POST /media/sign` (purpose "company"); replaced images are deleted in the background. Changing the GSTIN removes the GST-verified badge until it is re-verified.',
  })
  @ApiZodBody('UpdateCompanyInput', updateCompanySchema)
  @ApiOkEnvelope({ name: 'SellerCompany', schema: sellerCompanySchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'COMPANY_REQUIRED / MEDIA_FORBIDDEN' },
  )
  update(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(updateCompanySchema)) body: z.output<typeof updateCompanySchema>,
  ): Promise<SellerCompany> {
    return this.companies.update(user, body);
  }

  @Get('overview')
  @Roles('SELLER')
  @ApiOperation({
    operationId: 'getSellerOverview',
    summary: 'Seller dashboard home: counts, completeness and latest enquiries',
  })
  @ApiOkEnvelope({ name: 'SellerOverview', schema: sellerOverviewSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  overview(@CurrentUser() user: AuthUser): Promise<SellerOverview> {
    return this.overviews.overview(user);
  }
}
