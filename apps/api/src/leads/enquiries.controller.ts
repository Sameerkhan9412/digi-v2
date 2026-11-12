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
  createEnquirySchema,
  type EnquiryCreated,
  enquiryCreatedSchema,
  enquirySummarySchema,
  type EnquirySummary,
  type RevealedContact,
  revealedContactSchema,
  reviewListQuerySchema as pageQuerySchema,
  type SellerEnquiryDetail,
  sellerEnquiryDetailSchema,
  sellerEnquiryQuerySchema,
  updateEnquirySchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { Idempotent } from '../common/idempotency.interceptor';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { EnquiriesService } from './enquiries.service';

const summaryListSchema = z.array(enquirySummarySchema);
const revealBodySchema = z.object({ productId: z.string().min(1).max(40).optional() });

@ApiTags('leads')
@Controller()
export class EnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  @Public()
  @Post('enquiries')
  @HttpCode(HttpStatus.CREATED)
  @Idempotent()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createEnquiry',
    summary: 'Send an enquiry to a supplier ("Get Best Price")',
    description:
      'Works signed in or as a guest. Signed-in buyers use their verified email. Opens a conversation thread and notifies the seller. Send an `Idempotency-Key` header to retry safely. Leave `website` empty (spam trap).',
  })
  @ApiZodBody('CreateEnquiryInput', createEnquirySchema)
  @ApiOkEnvelope({ name: 'EnquiryCreated', schema: enquiryCreatedSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'CANNOT_ENQUIRE_OWN_COMPANY' },
    { status: 404, description: 'PRODUCT_NOT_FOUND / COMPANY_NOT_FOUND' },
    { status: 409, description: 'IDEMPOTENCY_IN_PROGRESS' },
    { status: 422, description: 'IDEMPOTENCY_KEY_REUSED' },
    { status: 429, description: 'ENQUIRY_DAILY_LIMIT / RATE_LIMITED' },
  )
  create(
    @Body(new ZodValidationPipe(createEnquirySchema)) body: z.output<typeof createEnquirySchema>,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<EnquiryCreated> {
    return this.enquiries.create(body, user);
  }

  @Post('companies/:slug/contact')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('accessToken')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'revealCompanyContact',
    summary: 'Show a supplier’s full contact details ("Contact Supplier")',
    description:
      'Signed-in buyers only. Logged as a lead in the seller’s inbox, at most once per day per company.',
  })
  @ApiZodBody('RevealContactInput', revealBodySchema)
  @ApiOkEnvelope({ name: 'RevealedContact', schema: revealedContactSchema })
  @ApiErrorResponses(
    { status: 401, description: 'UNAUTHENTICATED' },
    { status: 404, description: 'COMPANY_NOT_FOUND' },
  )
  reveal(
    @CurrentUser() user: AuthUser,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(revealBodySchema)) body: z.output<typeof revealBodySchema>,
  ): Promise<RevealedContact> {
    return this.enquiries.revealContact(user, slug, body.productId);
  }

  @Get('buyer/enquiries')
  @ApiBearerAuth('accessToken')
  @ApiOperation({ operationId: 'listMyEnquiries', summary: 'Enquiries I have sent' })
  @ApiZodQuery(pageQuerySchema)
  @ApiOkEnvelope({ name: 'EnquirySummaryList', schema: summaryListSchema }, { paginated: true })
  async buyerList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(pageQuerySchema)) query: z.output<typeof pageQuerySchema>,
  ): Promise<Envelope<EnquirySummary[]>> {
    const page = resolvePage(query);
    const result = await this.enquiries.buyerList(user, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('seller/enquiries')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @ApiOperation({ operationId: 'listSellerEnquiries', summary: 'Enquiry inbox (lead pipeline)' })
  @ApiZodQuery(sellerEnquiryQuerySchema)
  @ApiOkEnvelope({ name: 'EnquirySummaryList', schema: summaryListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  async sellerList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(sellerEnquiryQuerySchema))
    query: z.output<typeof sellerEnquiryQuerySchema>,
  ): Promise<Envelope<EnquirySummary[]>> {
    const page = resolvePage(query);
    const result = await this.enquiries.sellerList(user, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('seller/enquiries/:id')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'getSellerEnquiry',
    summary: 'Enquiry detail with buyer contact (marks it read)',
  })
  @ApiOkEnvelope({ name: 'SellerEnquiryDetail', schema: sellerEnquiryDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'ENQUIRY_NOT_FOUND' })
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<SellerEnquiryDetail> {
    return this.enquiries.sellerDetail(user, id);
  }

  @Patch('seller/enquiries/:id')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'updateSellerEnquiry',
    summary: 'Move an enquiry through the pipeline (New → Contacted → Quoted → Won / Lost)',
  })
  @ApiZodBody('UpdateEnquiryInput', updateEnquirySchema)
  @ApiOkEnvelope({ name: 'SellerEnquiryDetail', schema: sellerEnquiryDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'ENQUIRY_NOT_FOUND' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEnquirySchema)) body: z.output<typeof updateEnquirySchema>,
  ): Promise<SellerEnquiryDetail> {
    return this.enquiries.updateStatus(user, id, body.status);
  }
}
