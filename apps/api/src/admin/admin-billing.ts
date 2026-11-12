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
  Res,
} from '@nestjs/common';
import {
  type AdminCreditPack,
  adminCreditPackSchema,
  type AdminPaymentDetail,
  adminPaymentDetailSchema,
  type AdminPaymentQuery,
  adminPaymentQuerySchema,
  type AdminPaymentRow,
  adminPaymentRowSchema,
  type AdminPlan,
  adminPlanSchema,
  adjustCreditsSchema,
  type BillingSummary,
  billingSummarySchema,
  type CompanyCredits,
  companyCreditsSchema,
  createCreditPackSchema,
  createPlanSchema,
  ERROR_CODES,
  formatPaise,
  refundPaymentSchema,
  updateCreditPackSchema,
  updatePlanSchema,
} from '@digimart/shared';
import { ApiOkResponse, ApiOperation, ApiProduces } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { InvoicesService } from '../billing/invoices.service';
import { PaymentsService } from '../billing/payments.service';
import { PlansService } from '../billing/plans.service';
import { AppException } from '../common/errors/app.exception';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { AdminController } from './admin.guard';
import { AuditService } from './audit.service';

type Out<S extends z.ZodType> = z.output<S>;
const planListSchema = z.array(adminPlanSchema);
const packListSchema = z.array(adminCreditPackSchema);
const rupees = (paise: number) => `₹${formatPaise(paise)}`;

/** Plans, credit packs, payments, refunds and manual credits (ADR-0014). Every write audited. */
@AdminController('admin')
@Controller('admin')
export class AdminBillingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
    private readonly payments: PaymentsService,
    private readonly invoices: InvoicesService,
    private readonly audit: AuditService,
  ) {}

  /* ───────────── plans ───────────── */

  @Get('plans')
  @ApiOperation({
    operationId: 'listAdminPlans',
    summary: 'Membership plans, with active subscribers',
  })
  @ApiOkEnvelope({ name: 'AdminPlanList', schema: planListSchema })
  planList(): Promise<AdminPlan[]> {
    return this.plans.adminPlans();
  }

  @Post('plans')
  @ApiOperation({ operationId: 'createAdminPlan', summary: 'Add a membership plan' })
  @ApiZodBody('CreatePlanInput', createPlanSchema)
  @ApiOkEnvelope({ name: 'AdminPlanList', schema: planListSchema }, { status: 201 })
  @ApiErrorResponses({ status: 409, description: 'SLUG_TAKEN (code)' })
  async createPlan(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(createPlanSchema)) body: Out<typeof createPlanSchema>,
  ): Promise<AdminPlan[]> {
    const plan = await this.plans.createPlan(body);
    await this.audit.record({
      actorId: admin.id,
      action: 'plan.create',
      entityType: 'plan',
      entityId: plan.id,
      summary: `Added plan ${plan.name} (${rupees(plan.pricePaise)})`,
    });
    return this.plans.adminPlans();
  }

  @Patch('plans/:id')
  @ApiOperation({
    operationId: 'updateAdminPlan',
    summary: 'Edit a plan (new prices and limits apply to new purchases; limits apply at once)',
  })
  @ApiZodBody('UpdatePlanInput', updatePlanSchema)
  @ApiOkEnvelope({ name: 'AdminPlanList', schema: planListSchema })
  @ApiErrorResponses({ status: 404, description: 'PLAN_NOT_FOUND' })
  async updatePlan(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePlanSchema)) body: Out<typeof updatePlanSchema>,
  ): Promise<AdminPlan[]> {
    const plan = await this.plans.updatePlan(id, body);
    await this.audit.record({
      actorId: admin.id,
      action: 'plan.update',
      entityType: 'plan',
      entityId: id,
      summary: `Edited plan ${plan.name}`,
      metadata: { fields: Object.keys(body) },
    });
    return this.plans.adminPlans();
  }

  /* ───────────── credit packs ───────────── */

  @Get('credit-packs')
  @ApiOperation({ operationId: 'listAdminCreditPacks', summary: 'Lead-credit packs, with sales' })
  @ApiOkEnvelope({ name: 'AdminCreditPackList', schema: packListSchema })
  packList(): Promise<AdminCreditPack[]> {
    return this.plans.adminPacks();
  }

  @Post('credit-packs')
  @ApiOperation({ operationId: 'createAdminCreditPack', summary: 'Add a credit pack' })
  @ApiZodBody('CreateCreditPackInput', createCreditPackSchema)
  @ApiOkEnvelope({ name: 'AdminCreditPackList', schema: packListSchema }, { status: 201 })
  @ApiErrorResponses({ status: 409, description: 'SLUG_TAKEN (code)' })
  async createPack(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(createCreditPackSchema)) body: Out<typeof createCreditPackSchema>,
  ): Promise<AdminCreditPack[]> {
    const pack = await this.plans.createPack(body);
    await this.audit.record({
      actorId: admin.id,
      action: 'credit-pack.create',
      entityType: 'credit-pack',
      entityId: pack.id,
      summary: `Added credit pack ${pack.name} (${pack.credits} for ${rupees(pack.pricePaise)})`,
    });
    return this.plans.adminPacks();
  }

  @Patch('credit-packs/:id')
  @ApiOperation({ operationId: 'updateAdminCreditPack', summary: 'Edit a credit pack' })
  @ApiZodBody('UpdateCreditPackInput', updateCreditPackSchema)
  @ApiOkEnvelope({ name: 'AdminCreditPackList', schema: packListSchema })
  @ApiErrorResponses({ status: 404, description: 'CREDIT_PACK_NOT_FOUND' })
  async updatePack(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCreditPackSchema)) body: Out<typeof updateCreditPackSchema>,
  ): Promise<AdminCreditPack[]> {
    const pack = await this.plans.updatePack(id, body);
    await this.audit.record({
      actorId: admin.id,
      action: 'credit-pack.update',
      entityType: 'credit-pack',
      entityId: id,
      summary: `Edited credit pack ${pack.name}`,
      metadata: { fields: Object.keys(body) },
    });
    return this.plans.adminPacks();
  }

  /* ───────────── payments and refunds ───────────── */

  @Get('payments')
  @ApiOperation({
    operationId: 'listAdminPayments',
    summary: 'Payments: search by company, Razorpay order or payment id; filter by status/kind',
  })
  @ApiZodQuery(adminPaymentQuerySchema)
  @ApiOkEnvelope(
    { name: 'AdminPaymentRowList', schema: z.array(adminPaymentRowSchema) },
    { paginated: true },
  )
  async paymentList(
    @Query(new ZodValidationPipe(adminPaymentQuerySchema)) query: AdminPaymentQuery,
  ): Promise<Envelope<AdminPaymentRow[]>> {
    const page = resolvePage(query);
    const result = await this.payments.adminList(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('payments/:id')
  @ApiOperation({
    operationId: 'getAdminPayment',
    summary: 'One payment: breakdown, invoices, refunds and webhook events',
  })
  @ApiOkEnvelope({ name: 'AdminPaymentDetail', schema: adminPaymentDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'PAYMENT_NOT_FOUND' })
  paymentDetail(@Param('id') id: string): Promise<AdminPaymentDetail> {
    return this.payments.adminDetail(id);
  }

  @Post('payments/:id/refund')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'refundAdminPayment',
    summary: 'Refund a payment through Razorpay',
    description:
      'Omit `amountPaise` for a full refund, which also ends the plan term or removes the pack’s unspent credits. Partial refunds revoke nothing. A credit note is issued and emailed when Razorpay processes the refund.',
  })
  @ApiZodBody('RefundPaymentInput', refundPaymentSchema)
  @ApiOkEnvelope({ name: 'AdminPaymentDetail', schema: adminPaymentDetailSchema })
  @ApiErrorResponses(
    { status: 404, description: 'PAYMENT_NOT_FOUND' },
    { status: 409, description: 'REFUND_NOT_ALLOWED' },
    { status: 502, description: 'PAYMENT_PROVIDER_ERROR' },
  )
  async refund(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(refundPaymentSchema)) body: Out<typeof refundPaymentSchema>,
  ): Promise<AdminPaymentDetail> {
    const before = await this.payments.adminDetail(id);
    const result = await this.payments.refund(admin.id, id, body);
    const amount = body.amountPaise ?? before.refundablePaise;
    await this.audit.record({
      actorId: admin.id,
      action: result.full ? 'payment.refund' : 'payment.refund-partial',
      entityType: 'payment',
      entityId: id,
      summary: `Refunded ${rupees(amount)} to ${before.company.name} (${before.description})`,
      reason: body.reason,
      metadata: { refundId: result.refundId, amountPaise: amount },
    });
    return this.payments.adminDetail(id);
  }

  @Get('invoices/:id/pdf')
  @ApiOperation({
    operationId: 'downloadAdminInvoice',
    summary: 'Any invoice or credit note as PDF',
  })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF file', schema: { type: 'string', format: 'binary' } })
  @ApiErrorResponses({ status: 404, description: 'INVOICE_NOT_FOUND' })
  async invoicePdf(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const { filename, body } = await this.invoices.pdf(id, null);
    res
      .status(200)
      .set({
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'private, no-store',
      })
      .send(body);
  }

  /* ───────────── a company's plan and credits ───────────── */

  @Get('companies/:id/billing')
  @ApiOperation({
    operationId: 'getAdminCompanyBilling',
    summary: 'A seller’s plan, usage and credits',
  })
  @ApiOkEnvelope({ name: 'BillingSummary', schema: billingSummarySchema })
  async companyBilling(@Param('id') id: string): Promise<BillingSummary> {
    await this.assertCompany(id);
    return this.plans.summary(id);
  }

  @Get('companies/:id/credits')
  @ApiOperation({
    operationId: 'getAdminCompanyCredits',
    summary: 'Credit balance and recent ledger',
  })
  @ApiOkEnvelope({ name: 'CompanyCredits', schema: companyCreditsSchema })
  async companyCredits(@Param('id') id: string): Promise<CompanyCredits> {
    await this.assertCompany(id);
    return this.plans.companyCredits(id);
  }

  @Post('companies/:id/credits')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'adjustAdminCompanyCredits',
    summary: 'Grant (positive) or remove (negative) lead credits, with a reason',
    description:
      'Grants never expire unless `expiresAt` is given. Removals take the soonest-expiring credits first and never take the balance below zero (`INSUFFICIENT_CREDITS`).',
  })
  @ApiZodBody('AdjustCreditsInput', adjustCreditsSchema)
  @ApiOkEnvelope({ name: 'CompanyCredits', schema: companyCreditsSchema })
  @ApiErrorResponses(
    { status: 402, description: 'INSUFFICIENT_CREDITS' },
    { status: 404, description: 'COMPANY_NOT_FOUND' },
  )
  async adjustCredits(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adjustCreditsSchema)) body: Out<typeof adjustCreditsSchema>,
  ): Promise<CompanyCredits> {
    const company = await this.assertCompany(id);
    await this.prisma.$transaction(async (tx) => {
      await this.plans.adjustCredits(admin.id, id, body, tx);
      await this.audit.record(
        {
          actorId: admin.id,
          action: body.amount > 0 ? 'credits.grant' : 'credits.debit',
          entityType: 'company',
          entityId: id,
          summary: `${body.amount > 0 ? 'Granted' : 'Removed'} ${Math.abs(body.amount)} lead credits ${body.amount > 0 ? 'to' : 'from'} ${company.name}`,
          reason: body.reason,
          metadata: { amount: body.amount, expiresAt: body.expiresAt ?? null },
        },
        tx,
      );
    });
    return this.plans.companyCredits(id);
  }

  private async assertCompany(id: string) {
    const company = await this.prisma.company.findUnique({ where: { id }, select: { name: true } });
    if (!company) {
      throw new AppException(
        ERROR_CODES.COMPANY_NOT_FOUND,
        'Company not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return company;
  }
}
