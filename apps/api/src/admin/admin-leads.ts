import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AdminRequirement,
  type AdminRequirementQuery,
  adminRequirementQuerySchema,
  adminRequirementSchema,
  type AdminReview,
  type AdminReviewQuery,
  adminReviewQuerySchema,
  adminReviewSchema,
  ERROR_CODES,
  moderateRequirementSchema,
  updateAdminReviewSchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import { Prisma, RequirementStatus } from '@prisma/client';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { type PageRequest, pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { NotificationService } from '../notifications/notification.service';
import { enqueueLeadMatch } from '../leads/requirements.service';
import { PrismaService } from '../prisma/prisma.service';
import { JobsQueue } from '../queue/jobs.queue';
import { toNumber } from '../search/cards.service';
import { AdminController } from './admin.guard';
import { invalidTransition, requirementTransition } from './admin-rules';
import { AuditService } from './audit.service';

type ModerateRequirement = z.output<typeof moderateRequirementSchema>;

const requirementSelect = {
  id: true,
  title: true,
  description: true,
  status: true,
  quantity: true,
  unit: true,
  budget: true,
  city: true,
  state: true,
  timeline: true,
  attachments: true,
  contactName: true,
  contactEmail: true,
  contactPhone: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { name: true, slug: true } },
  buyer: { select: { id: true, name: true, email: true } },
  _count: { select: { quotations: true, unlocks: true } },
} satisfies Prisma.RequirementSelect;

type RequirementRecord = Prisma.RequirementGetPayload<{ select: typeof requirementSelect }>;

function toRequirement(row: RequirementRecord): AdminRequirement {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    category: row.category,
    quantity: row.quantity,
    unit: row.unit,
    budget: toNumber(row.budget),
    city: row.city,
    state: row.state,
    timeline: row.timeline,
    contactName: row.contactName,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    buyer: row.buyer,
    attachmentCount: Array.isArray(row.attachments) ? row.attachments.length : 0,
    quotationCount: row._count.quotations,
    unlockCount: row._count.unlocks,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const reviewSelect = {
  id: true,
  rating: true,
  title: true,
  comment: true,
  isHidden: true,
  createdAt: true,
  product: {
    select: { id: true, name: true, slug: true, company: { select: { name: true, slug: true } } },
  },
  user: { select: { id: true, name: true, email: true } },
} satisfies Prisma.ReviewSelect;

type ReviewRecord = Prisma.ReviewGetPayload<{ select: typeof reviewSelect }>;

function toReview(row: ReviewRecord): AdminReview {
  const { company, ...product } = row.product;
  return {
    id: row.id,
    rating: row.rating,
    title: row.title,
    comment: row.comment,
    isHidden: row.isHidden,
    product,
    company,
    author: row.user,
    createdAt: row.createdAt.toISOString(),
  };
}

const VERB = { approve: 'Approved', close: 'Closed', spam: 'Marked as spam', reopen: 'Reopened' };

/** Buy-lead and review moderation (ADR-0012). */
@Injectable()
export class AdminLeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly cms: CmsService,
    private readonly jobs: JobsQueue,
  ) {}

  async requirements(
    query: AdminRequirementQuery,
    page: PageRequest,
  ): Promise<{ items: AdminRequirement[]; total: number }> {
    const where: Prisma.RequirementWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { contactEmail: { contains: query.q, mode: 'insensitive' } },
              { contactName: { contains: query.q, mode: 'insensitive' } },
              { city: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.requirement.findMany({
        where,
        orderBy: [{ createdAt: query.sort === 'oldest' ? 'asc' : 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: requirementSelect,
      }),
      this.prisma.requirement.count({ where }),
    ]);
    return { items: rows.map(toRequirement), total };
  }

  async moderateRequirement(
    admin: AuthUser,
    id: string,
    input: ModerateRequirement,
  ): Promise<AdminRequirement> {
    const current = await this.prisma.requirement.findUnique({
      where: { id },
      select: { title: true, status: true, buyerId: true, contactEmail: true },
    });
    if (!current) {
      throw new AppException(
        ERROR_CODES.REQUIREMENT_NOT_FOUND,
        'Requirement not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const status = requirementTransition(current.status, input.action);
    if (!status) throw invalidTransition('buy lead', current.status, input.action);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.requirement.update({
        where: { id },
        data: { status },
        select: requirementSelect,
      });
      await this.audit.record(
        {
          actorId: admin.id,
          action: `requirement.${input.action}`,
          entityType: 'requirement',
          entityId: id,
          summary: `${VERB[input.action]}: ${current.title}`,
          reason: input.reason || null,
          metadata: { from: current.status, to: status },
        },
        tx,
      );
      return updated;
    });

    // Tell the buyer (or guest) when their requirement goes live after review, and match it
    // to sellers now (ADR-0016).
    if (current.status === RequirementStatus.PENDING && status === RequirementStatus.OPEN) {
      await enqueueLeadMatch(this.jobs, id);
      await this.notifications.notify({
        ...(current.buyerId ? { userId: current.buyerId } : { email: current.contactEmail }),
        type: 'SYSTEM',
        title: 'Your requirement is live',
        body: `“${current.title}” is now visible to matching suppliers. Quotations will arrive by email and in your dashboard.`,
        link: current.buyerId ? '/buyer/requirements' : `/buy-leads/${id}`,
        ctaLabel: 'View requirement',
      });
    }
    await this.cms.invalidateHome();
    return toRequirement(row);
  }

  async reviews(
    query: AdminReviewQuery,
    page: PageRequest,
  ): Promise<{ items: AdminReview[]; total: number }> {
    const where: Prisma.ReviewWhereInput = {
      ...(query.hidden !== undefined ? { isHidden: query.hidden } : {}),
      ...(query.rating ? { rating: query.rating } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { comment: { contains: query.q, mode: 'insensitive' } },
              { product: { name: { contains: query.q, mode: 'insensitive' } } },
              { user: { email: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ReviewOrderByWithRelationInput[] =
      query.sort === 'lowest'
        ? [{ rating: 'asc' }, { createdAt: 'desc' }]
        : [{ createdAt: query.sort === 'oldest' ? 'asc' : 'desc' }];
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: [...orderBy, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: reviewSelect,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map(toReview), total };
  }

  async setReviewHidden(
    admin: AuthUser,
    id: string,
    input: z.output<typeof updateAdminReviewSchema>,
  ): Promise<AdminReview> {
    const current = await this.prisma.review.findUnique({
      where: { id },
      select: { isHidden: true, product: { select: { name: true } } },
    });
    if (!current) {
      throw new AppException(
        ERROR_CODES.REVIEW_NOT_FOUND,
        'Review not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.review.update({
        where: { id },
        data: { isHidden: input.isHidden },
        select: reviewSelect,
      });
      if (current.isHidden !== input.isHidden) {
        await this.audit.record(
          {
            actorId: admin.id,
            action: input.isHidden ? 'review.hide' : 'review.show',
            entityType: 'review',
            entityId: id,
            summary: `${input.isHidden ? 'Hid' : 'Restored'} a review of ${current.product.name}`,
            reason: input.reason || null,
          },
          tx,
        );
      }
      return updated;
    });
    return toReview(row);
  }
}

@AdminController('admin')
@Controller('admin')
export class AdminLeadsController {
  constructor(private readonly leads: AdminLeadsService) {}

  @Get('requirements')
  @ApiOperation({
    operationId: 'listAdminRequirements',
    summary: 'Buy leads in any status with full contact details (status=PENDING is the queue)',
  })
  @ApiZodQuery(adminRequirementQuerySchema)
  @ApiOkEnvelope(
    { name: 'AdminRequirementList', schema: z.array(adminRequirementSchema) },
    { paginated: true },
  )
  async requirements(
    @Query(new ZodValidationPipe(adminRequirementQuerySchema)) query: AdminRequirementQuery,
  ): Promise<Envelope<AdminRequirement[]>> {
    const page = resolvePage(query);
    const result = await this.leads.requirements(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Post('requirements/:id/moderate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'moderateAdminRequirement',
    summary: 'Approve, close, mark as spam or reopen a buy lead',
    description:
      '`approve`: pending → open (the buyer is told it is live). `close`: open → closed. `spam`: pending, open or closed → spam (hidden everywhere). `reopen`: closed or spam → open.',
  })
  @ApiZodBody('ModerateRequirementInput', moderateRequirementSchema)
  @ApiOkEnvelope({ name: 'AdminRequirement', schema: adminRequirementSchema })
  @ApiErrorResponses(
    { status: 404, description: 'REQUIREMENT_NOT_FOUND' },
    { status: 409, description: 'INVALID_STATUS_TRANSITION' },
  )
  moderate(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderateRequirementSchema)) body: ModerateRequirement,
  ): Promise<AdminRequirement> {
    return this.leads.moderateRequirement(admin, id, body);
  }

  @Get('reviews')
  @ApiOperation({ operationId: 'listAdminReviews', summary: 'Product reviews, hidden or visible' })
  @ApiZodQuery(adminReviewQuerySchema)
  @ApiOkEnvelope(
    { name: 'AdminReviewList', schema: z.array(adminReviewSchema) },
    { paginated: true },
  )
  async reviews(
    @Query(new ZodValidationPipe(adminReviewQuerySchema)) query: AdminReviewQuery,
  ): Promise<Envelope<AdminReview[]>> {
    const page = resolvePage(query);
    const result = await this.leads.reviews(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Patch('reviews/:id')
  @ApiOperation({
    operationId: 'updateAdminReview',
    summary: 'Hide or restore a review (hidden reviews leave ratings at once)',
  })
  @ApiZodBody('UpdateAdminReviewInput', updateAdminReviewSchema)
  @ApiOkEnvelope({ name: 'AdminReview', schema: adminReviewSchema })
  @ApiErrorResponses({ status: 404, description: 'REVIEW_NOT_FOUND' })
  updateReview(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAdminReviewSchema))
    body: z.output<typeof updateAdminReviewSchema>,
  ): Promise<AdminReview> {
    return this.leads.setReviewHidden(admin, id, body);
  }
}
