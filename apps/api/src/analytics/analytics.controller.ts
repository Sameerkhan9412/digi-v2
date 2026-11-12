import { Controller, Get, Query } from '@nestjs/common';
import {
  analyticsQuerySchema,
  type SellerAnalytics,
  sellerAnalyticsSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { AnalyticsService } from './analytics.service';

@ApiTags('seller')
@ApiBearerAuth('accessToken')
@Roles('SELLER')
@Controller('seller')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('analytics')
  @ApiOperation({
    operationId: 'getSellerAnalytics',
    summary: 'My analytics: daily views, contact reveals and enquiries, top products',
    description:
      'Days are Indian calendar days. `previous` holds the same totals for the period just before, for comparisons. Product views are counted once per visitor per 30 minutes.',
  })
  @ApiZodQuery(analyticsQuerySchema)
  @ApiOkEnvelope({ name: 'SellerAnalytics', schema: sellerAnalyticsSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  get(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(analyticsQuerySchema))
    query: z.output<typeof analyticsQuerySchema>,
  ): Promise<SellerAnalytics> {
    return this.analytics.sellerAnalytics(user.companyId ?? '', query.days);
  }
}
