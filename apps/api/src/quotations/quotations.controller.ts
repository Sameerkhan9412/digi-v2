import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createQuotationSchema,
  decideQuotationSchema,
  type Quotation,
  quotationListQuerySchema,
  quotationSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { Idempotent } from '../common/idempotency.interceptor';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { QuotationsService } from './quotations.service';

const quotationListSchema = z.array(quotationSchema);

@ApiTags('quotations')
@ApiBearerAuth('accessToken')
@Controller()
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Post('quotations')
  @HttpCode(HttpStatus.CREATED)
  @Roles('SELLER')
  @Idempotent()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createQuotation',
    summary: 'Send a quotation on an enquiry or a buy lead',
    description:
      'Send exactly one of `enquiryId` or `requirementId`. Amounts are computed by the server (line items × unit price, plus GST). A buy-lead quotation opens a conversation with the buyer. Supports `Idempotency-Key`.',
  })
  @ApiZodBody('CreateQuotationInput', createQuotationSchema)
  @ApiOkEnvelope({ name: 'Quotation', schema: quotationSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'COMPANY_REQUIRED / CANNOT_QUOTE_OWN_REQUIREMENT' },
    { status: 404, description: 'ENQUIRY_NOT_FOUND / REQUIREMENT_NOT_FOUND' },
    { status: 409, description: 'REQUIREMENT_CLOSED / IDEMPOTENCY_IN_PROGRESS' },
  )
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createQuotationSchema))
    body: z.output<typeof createQuotationSchema>,
  ): Promise<Quotation> {
    return this.quotations.create(user, body);
  }

  @Get('buyer/quotations')
  @ApiOperation({
    operationId: 'listMyQuotations',
    summary: 'Quotations I have received (filter by requirement to compare)',
  })
  @ApiZodQuery(quotationListQuerySchema)
  @ApiOkEnvelope({ name: 'QuotationList', schema: quotationListSchema }, { paginated: true })
  async buyerList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(quotationListQuerySchema))
    query: z.output<typeof quotationListQuerySchema>,
  ): Promise<Envelope<Quotation[]>> {
    const page = resolvePage(query);
    const result = await this.quotations.buyerList(user, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('seller/quotations')
  @Roles('SELLER')
  @ApiOperation({ operationId: 'listSellerQuotations', summary: 'Quotations my company has sent' })
  @ApiZodQuery(quotationListQuerySchema)
  @ApiOkEnvelope({ name: 'QuotationList', schema: quotationListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 403, description: 'COMPANY_REQUIRED' })
  async sellerList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(quotationListQuerySchema))
    query: z.output<typeof quotationListQuerySchema>,
  ): Promise<Envelope<Quotation[]>> {
    const page = resolvePage(query);
    const result = await this.quotations.sellerList(user, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('quotations/:id')
  @ApiOperation({
    operationId: 'getQuotation',
    summary: 'Quotation detail (buyer or quoting company)',
  })
  @ApiOkEnvelope({ name: 'Quotation', schema: quotationSchema })
  @ApiErrorResponses({ status: 404, description: 'QUOTATION_NOT_FOUND' })
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Quotation> {
    return this.quotations.detail(user, id);
  }

  @Patch('quotations/:id')
  @ApiOperation({
    operationId: 'decideQuotation',
    summary: 'Accept or decline a quotation (buyer)',
  })
  @ApiZodBody('DecideQuotationInput', decideQuotationSchema)
  @ApiOkEnvelope({ name: 'Quotation', schema: quotationSchema })
  @ApiErrorResponses(
    { status: 404, description: 'QUOTATION_NOT_FOUND' },
    { status: 409, description: 'QUOTATION_ALREADY_DECIDED / QUOTATION_EXPIRED' },
  )
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(decideQuotationSchema))
    body: z.output<typeof decideQuotationSchema>,
  ): Promise<Quotation> {
    return this.quotations.decide(user, id, body.status);
  }
}
