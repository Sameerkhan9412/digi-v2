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
  type BuyerRequirement,
  buyerRequirementSchema,
  type BuyLeadCard,
  buyLeadCardSchema,
  type BuyLeadDetail,
  buyLeadDetailSchema,
  buyLeadListQuerySchema,
  buyLeadListSchema,
  type BuyLeadListQuery,
  createRequirementSchema,
  reviewListQuerySchema as pageQuerySchema,
  sellerLeadQuerySchema,
  updateRequirementSchema,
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
import { SearchService } from '../search/search.types';
import { RequirementsService, type SellerLead } from './requirements.service';

const sellerLeadListSchema = z.array(
  buyLeadCardSchema.extend({ unlocked: z.boolean(), quoted: z.boolean() }),
);
const buyerRequirementListSchema = z.array(buyerRequirementSchema);

/** Requirements (buy leads): post, browse, unlock, and the buyer's own list. */
@ApiTags('leads')
@Controller()
export class BuyLeadsController {
  constructor(
    private readonly search: SearchService,
    private readonly requirements: RequirementsService,
  ) {}

  @Public()
  @Post('requirements')
  @HttpCode(HttpStatus.CREATED)
  @Idempotent()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createRequirement',
    summary: 'Post a requirement (becomes a buy lead)',
    description:
      'Signed-in buyers: live immediately (OPEN). Guests: PENDING until approved by an admin. Attachments require sign-in and your own uploads. Leave `website` empty (spam trap). Supports `Idempotency-Key`.',
  })
  @ApiZodBody('CreateRequirementInput', createRequirementSchema)
  @ApiOkEnvelope({ name: 'BuyerRequirement', schema: buyerRequirementSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'MEDIA_FORBIDDEN' },
    { status: 429, description: 'RATE_LIMITED' },
  )
  create(
    @Body(new ZodValidationPipe(createRequirementSchema))
    body: z.output<typeof createRequirementSchema>,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<BuyerRequirement> {
    return this.requirements.create(body, user);
  }

  @Get('buyer/requirements')
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'listMyRequirements',
    summary: 'My requirements with quotation counts',
  })
  @ApiZodQuery(pageQuerySchema)
  @ApiOkEnvelope(
    { name: 'BuyerRequirementList', schema: buyerRequirementListSchema },
    { paginated: true },
  )
  async buyerList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(pageQuerySchema)) query: z.output<typeof pageQuerySchema>,
  ): Promise<Envelope<BuyerRequirement[]>> {
    const page = resolvePage(query);
    const result = await this.requirements.buyerList(user, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Patch('buyer/requirements/:id')
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'closeMyRequirement',
    summary: 'Close my requirement (stops new quotations)',
  })
  @ApiZodBody('UpdateRequirementInput', updateRequirementSchema)
  @ApiOkEnvelope({ name: 'BuyerRequirement', schema: buyerRequirementSchema })
  @ApiErrorResponses({ status: 404, description: 'REQUIREMENT_NOT_FOUND' })
  close(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRequirementSchema))
    _body: z.output<typeof updateRequirementSchema>,
  ): Promise<BuyerRequirement> {
    return this.requirements.close(user, id);
  }

  @Public()
  @Get('buy-leads')
  @ApiOperation({
    operationId: 'listBuyLeads',
    summary: 'Open buy leads (requirements posted by buyers)',
  })
  @ApiZodQuery(buyLeadListQuerySchema)
  @ApiOkEnvelope({ name: 'BuyLeadList', schema: buyLeadListSchema }, { paginated: true })
  async list(
    @Query(new ZodValidationPipe(buyLeadListQuerySchema)) query: BuyLeadListQuery,
  ): Promise<Envelope<BuyLeadCard[]>> {
    const page = resolvePage(query);
    const result = await this.search.buyLeads({ ...query, page });
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Public()
  @Get('buy-leads/:id')
  @ApiOperation({
    operationId: 'getBuyLead',
    summary: 'Buy lead detail',
    description:
      'Contact details and attachments are included only after your company unlocks the lead.',
  })
  @ApiOkEnvelope({ name: 'BuyLeadDetail', schema: buyLeadDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'REQUIREMENT_NOT_FOUND' })
  detail(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<BuyLeadDetail> {
    return this.requirements.detail(id, user);
  }

  @Post('buy-leads/:id/unlock')
  @HttpCode(HttpStatus.OK)
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'unlockBuyLead',
    summary: 'Unlock a buy lead’s contact details',
    description:
      'Free during Phase 1 (25 per company per day); paid credits arrive in Phase 3. Idempotent per lead.',
  })
  @ApiOkEnvelope({ name: 'BuyLeadDetail', schema: buyLeadDetailSchema })
  @ApiErrorResponses(
    { status: 403, description: 'COMPANY_REQUIRED / FORBIDDEN (own requirement)' },
    { status: 404, description: 'REQUIREMENT_NOT_FOUND' },
    { status: 409, description: 'REQUIREMENT_CLOSED' },
    { status: 402, description: 'INSUFFICIENT_CREDITS (buy a credit pack or upgrade)' },
    { status: 429, description: 'UNLOCK_LIMIT_REACHED' },
  )
  unlock(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<BuyLeadDetail> {
    return this.requirements.unlock(user, id);
  }

  @Get('seller/leads')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @ApiOperation({
    operationId: 'listSellerLeads',
    summary: 'Buy leads for my categories',
    description:
      '`scope=matched` (default) limits to categories my company sells in; `scope=all` shows every open lead.',
  })
  @ApiZodQuery(sellerLeadQuerySchema)
  @ApiOkEnvelope({ name: 'SellerLeadList', schema: sellerLeadListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 403, description: 'COMPANY_REQUIRED' })
  async sellerLeads(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(sellerLeadQuerySchema))
    query: z.output<typeof sellerLeadQuerySchema>,
  ): Promise<Envelope<SellerLead[]>> {
    const page = resolvePage(query);
    const result = await this.requirements.sellerLeads(user, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }
}
