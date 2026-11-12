import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common';
import {
  billingListQuerySchema,
  type BillingSummary,
  billingSummarySchema,
  creditListQuerySchema,
  creditTransactionSchema,
  type CreditTransactionView,
  createOrderSchema,
  invoiceRowSchema,
  type InvoiceRow,
  type Order,
  orderSchema,
  paymentRowSchema,
  type PaymentRow,
  paymentStatusSchema,
  type PaymentStatusView,
  type Pricing,
  pricingSchema,
  verifyPaymentSchema,
} from '@digimart/shared';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { PlansService } from './plans.service';

const companyOf = (user: AuthUser) => user.companyId ?? '';

@ApiTags('billing')
@Controller()
export class PricingController {
  constructor(private readonly plans: PlansService) {}

  @Public()
  @Get('pricing')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({
    operationId: 'getPricing',
    summary: 'Membership plans and lead-credit packs (prices exclude 18% GST; totals include it)',
  })
  @ApiOkEnvelope({ name: 'Pricing', schema: pricingSchema })
  pricing(): Promise<Pricing> {
    return this.plans.pricing();
  }
}

@ApiTags('billing')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('orders')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createPaymentOrder',
    summary: 'Start buying a plan or a credit pack (creates a Razorpay order)',
    description:
      'Returns everything Razorpay Checkout needs plus the price breakdown to show first. Plans: a new term starts now; the same plan renews from the end of the current term; a higher plan starts now with unused days credited; a lower plan is refused while a term runs (`PLAN_DOWNGRADE_NOT_ALLOWED`). Nothing is granted until Razorpay confirms the payment.',
  })
  @ApiZodBody('CreateOrderInput', createOrderSchema)
  @ApiOkEnvelope({ name: 'Order', schema: orderSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 403, description: 'COMPANY_REQUIRED' },
    { status: 404, description: 'PLAN_NOT_FOUND / CREDIT_PACK_NOT_FOUND' },
    { status: 409, description: 'PLAN_DOWNGRADE_NOT_ALLOWED' },
    { status: 422, description: 'BILLING_ADDRESS_INVALID (state needed for GST)' },
    { status: 503, description: 'PAYMENTS_UNAVAILABLE' },
  )
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createOrderSchema)) body: z.output<typeof createOrderSchema>,
  ): Promise<Order> {
    return this.payments.createOrder(user, body);
  }

  @Post(':id/verify')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'verifyPayment',
    summary: 'Report the Razorpay Checkout result (signature-checked)',
    description:
      'Send the three fields from Checkout’s success handler. A valid signature is recorded, but the order is fulfilled only when Razorpay confirms it (webhook, or a server-side check). Poll `GET /payments/{id}` until `PAID` or `FAILED`.',
  })
  @ApiZodBody('VerifyPaymentInput', verifyPaymentSchema)
  @ApiOkEnvelope({ name: 'PaymentStatus', schema: paymentStatusSchema })
  @ApiErrorResponses(
    { status: 400, description: 'PAYMENT_SIGNATURE_INVALID' },
    { status: 404, description: 'PAYMENT_NOT_FOUND' },
  )
  verify(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(verifyPaymentSchema)) body: z.output<typeof verifyPaymentSchema>,
  ): Promise<PaymentStatusView> {
    return this.payments.verifyCheckout(user, id, body);
  }

  @Get(':id')
  @Roles('SELLER')
  @ApiBearerAuth('accessToken')
  @SkipThrottle()
  @ApiOperation({ operationId: 'getPaymentStatus', summary: 'Status of one of my payments' })
  @ApiOkEnvelope({ name: 'PaymentStatus', schema: paymentStatusSchema })
  @ApiErrorResponses({ status: 404, description: 'PAYMENT_NOT_FOUND' })
  status(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<PaymentStatusView> {
    return this.payments.status(user, id);
  }

  /** Razorpay → us. Configure in the Razorpay dashboard (runbook). Not for clients. */
  @Public()
  @SkipThrottle()
  @Post('webhooks/razorpay')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
  ) {
    return this.payments.handleWebhook(req.rawBody, signature ?? '', eventId ?? '');
  }
}

@ApiTags('billing')
@ApiBearerAuth('accessToken')
@Roles('SELLER')
@Controller('seller')
export class SellerBillingController {
  constructor(
    private readonly plans: PlansService,
    private readonly payments: PaymentsService,
    private readonly invoices: InvoicesService,
  ) {}

  @Get('billing')
  @ApiOperation({
    operationId: 'getSellerBilling',
    summary: 'My plan, its limits and usage, and my lead-credit balance',
  })
  @ApiOkEnvelope({ name: 'BillingSummary', schema: billingSummarySchema })
  summary(@CurrentUser() user: AuthUser): Promise<BillingSummary> {
    return this.plans.summary(companyOf(user));
  }

  @Get('credits')
  @ApiOperation({
    operationId: 'listSellerCredits',
    summary: 'Lead-credit history: grants, unlocks, expiries (newest first)',
  })
  @ApiZodQuery(creditListQuerySchema)
  @ApiOkEnvelope(
    { name: 'CreditTransactionList', schema: z.array(creditTransactionSchema) },
    { paginated: true },
  )
  async credits(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(creditListQuerySchema))
    query: z.output<typeof creditListQuerySchema>,
  ): Promise<Envelope<CreditTransactionView[]>> {
    const page = resolvePage(query);
    const result = await this.plans.credits(companyOf(user), page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('invoices')
  @ApiOperation({ operationId: 'listSellerInvoices', summary: 'My GST invoices and credit notes' })
  @ApiZodQuery(billingListQuerySchema)
  @ApiOkEnvelope({ name: 'InvoiceList', schema: z.array(invoiceRowSchema) }, { paginated: true })
  async invoiceList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(billingListQuerySchema))
    query: z.output<typeof billingListQuerySchema>,
  ): Promise<Envelope<InvoiceRow[]>> {
    const page = resolvePage(query);
    const result = await this.invoices.listForCompany(companyOf(user), page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('invoices/:id/pdf')
  @ApiOperation({ operationId: 'downloadSellerInvoice', summary: 'Download an invoice as PDF' })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF file', schema: { type: 'string', format: 'binary' } })
  @ApiErrorResponses({ status: 404, description: 'INVOICE_NOT_FOUND' })
  async invoicePdf(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, body } = await this.invoices.pdf(id, companyOf(user));
    res
      .status(200)
      .set({
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'private, no-store',
      })
      .send(body);
  }

  @Get('payments')
  @ApiOperation({ operationId: 'listSellerPayments', summary: 'My payments (all statuses)' })
  @ApiZodQuery(billingListQuerySchema)
  @ApiOkEnvelope({ name: 'PaymentRowList', schema: z.array(paymentRowSchema) }, { paginated: true })
  async paymentList(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(billingListQuerySchema))
    query: z.output<typeof billingListQuerySchema>,
  ): Promise<Envelope<PaymentRow[]>> {
    const page = resolvePage(query);
    const result = await this.payments.listForCompany(companyOf(user), page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }
}
