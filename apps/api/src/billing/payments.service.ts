import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AdminPaymentDetail,
  type AdminPaymentQuery,
  type AdminPaymentRow,
  type createOrderSchema,
  ERROR_CODES,
  formatPaise,
  gstBreakdown,
  type InvoiceEmailJob,
  JOB_NAMES,
  type Order,
  type PaymentRow,
  type PaymentStatusView,
  PlanChangeError,
  QUEUE_NAMES,
  quotePlan,
  type Quote,
  type refundPaymentSchema,
  type verifyPaymentSchema,
} from '@digimart/shared';
import {
  CreditReason,
  InvoiceType,
  PaymentKind,
  PaymentStatus,
  Prisma,
  RefundStatus,
  SubscriptionStatus,
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { JobsQueue } from '../queue/jobs.queue';
import { RedisService } from '../redis/redis.service';
import { EntitlementsService } from './entitlements.service';
import { InvoicesService, toInvoiceRow } from './invoices.service';
import { type RazorpayPayment, type RazorpayRefund, RazorpayClient } from './razorpay.client';

type CreateOrder = z.output<typeof createOrderSchema>;
type VerifyPayment = z.output<typeof verifyPaymentSchema>;
type RefundInput = z.output<typeof refundPaymentSchema>;

const DAY_MS = 24 * 3600 * 1000;
const dateText = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(date);
const rupees = (paise: number) => `₹${formatPaise(paise)}`;

const PAYMENT_ROW_SELECT = {
  id: true,
  kind: true,
  description: true,
  status: true,
  amountPaise: true,
  refundedPaise: true,
  method: true,
  createdAt: true,
  paidAt: true,
  razorpayOrderId: true,
  razorpayPaymentId: true,
  company: { select: { id: true, name: true, slug: true } },
  invoices: {
    where: { type: InvoiceType.INVOICE },
    select: { id: true },
    take: 1,
  },
} satisfies Prisma.PaymentSelect;

type PaymentRowRecord = Prisma.PaymentGetPayload<{ select: typeof PAYMENT_ROW_SELECT }>;

function toPaymentRow(row: PaymentRowRecord): PaymentRow {
  return {
    id: row.id,
    kind: row.kind,
    description: row.description,
    status: row.status,
    amountPaise: row.amountPaise,
    refundedPaise: row.refundedPaise,
    method: row.method,
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    invoiceId: row.invoices[0]?.id ?? null,
  };
}

/** Outcome of applying Razorpay's view of a payment to ours. */
export type ApplyResult = 'fulfilled' | 'already' | 'failed' | 'pending' | 'mismatch';

/**
 * Razorpay Orders + Checkout for plans and credit packs (ADR-0014).
 *
 * Truth comes from Razorpay, never from the browser: the Checkout callback's signature is
 * verified and recorded, but an order is fulfilled only when Razorpay itself says the payment
 * is captured, by webhook (primary) or by a server-to-server fetch when the webhook is late
 * (fallback). Every path goes through `applyPayment`, whose CREATED → PAID transition is a
 * conditional update, so a payment is fulfilled exactly once however many times it arrives.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayClient,
    private readonly entitlements: EntitlementsService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationService,
    private readonly jobs: JobsQueue,
    private readonly redis: RedisService,
    private readonly cms: CmsService,
  ) {}

  /* ───────────── checkout ───────────── */

  async createOrder(user: AuthUser, input: CreateOrder, now = new Date()): Promise<Order> {
    const companyId = this.requireCompany(user);
    if (!this.razorpay.enabled) {
      throw new AppException(
        ERROR_CODES.PAYMENTS_UNAVAILABLE,
        'Online payments are not available right now.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const [company, account] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({
        where: { id: companyId },
        select: {
          name: true,
          gstNumber: true,
          address: true,
          city: true,
          state: true,
          pincode: true,
          email: true,
          phone: true,
        },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { name: true, email: true, phone: true },
      }),
    ]);
    const buyer = this.invoices.buyerFor(company, account.email);

    let description: string;
    let quote: Quote;
    let details: Record<string, unknown>;
    let planId: string | null = null;
    let creditPackId: string | null = null;

    if (input.kind === 'PLAN') {
      const plan = await this.prisma.plan.findFirst({
        where: { code: input.code, isActive: true },
      });
      if (!plan) throw this.notFound(ERROR_CODES.PLAN_NOT_FOUND, 'That plan is not available.');
      const { term } = await this.entitlements.current(companyId, now);
      let planQuote: ReturnType<typeof quotePlan>;
      try {
        planQuote = quotePlan(
          plan,
          term ? { plan: term.plan, startsAt: term.startsAt, endsAt: term.endsAt } : null,
          now,
          buyer.intraState,
        );
      } catch (error) {
        if (error instanceof PlanChangeError) {
          throw new AppException(
            error.reason === 'downgrade'
              ? ERROR_CODES.PLAN_DOWNGRADE_NOT_ALLOWED
              : ERROR_CODES.PLAN_NOT_FOUND,
            error.message,
            HttpStatus.CONFLICT,
          );
        }
        throw error;
      }
      planId = plan.id;
      const months = Math.round(plan.durationDays / 30.4);
      description = `${plan.name} plan, ${months} months`;
      quote = {
        action: planQuote.action,
        listPricePaise: planQuote.listPricePaise,
        adjustmentPaise: planQuote.adjustmentPaise,
        unusedDays: planQuote.unusedDays,
        taxablePaise: planQuote.taxablePaise,
        cgstPaise: planQuote.cgstPaise,
        sgstPaise: planQuote.sgstPaise,
        igstPaise: planQuote.igstPaise,
        gstPaise: planQuote.gstPaise,
        totalPaise: planQuote.totalPaise,
        startsAt: planQuote.startsAt.toISOString(),
        endsAt: planQuote.endsAt.toISOString(),
      };
      details = {
        plan: { code: plan.code, name: plan.name, durationDays: plan.durationDays },
        action: planQuote.action,
        adjustmentLabel:
          planQuote.adjustmentPaise > 0 && term
            ? `Unused ${planQuote.unusedDays} days of the ${term.plan.name} plan`
            : null,
      };
    } else {
      const pack = await this.prisma.creditPack.findFirst({
        where: { code: input.code, isActive: true },
      });
      if (!pack) {
        throw this.notFound(
          ERROR_CODES.CREDIT_PACK_NOT_FOUND,
          'That credit pack is not available.',
        );
      }
      creditPackId = pack.id;
      description = `${pack.name}: ${pack.credits} lead credits`;
      const gst = gstBreakdown(pack.pricePaise, buyer.intraState);
      quote = {
        action: 'pack',
        listPricePaise: pack.pricePaise,
        adjustmentPaise: 0,
        unusedDays: 0,
        ...gst,
        startsAt: null,
        endsAt: null,
      };
      details = { pack: { code: pack.code, name: pack.name, credits: pack.credits } };
    }

    const paymentId = randomUUID();
    const order = await this.razorpay.createOrder({
      amountPaise: quote.totalPaise,
      receipt: paymentId,
      notes: { paymentId, companyId, kind: input.kind, code: input.code },
    });
    if (order.amount !== quote.totalPaise) {
      throw new AppException(
        ERROR_CODES.PAYMENT_PROVIDER_ERROR,
        'The payment provider returned an unexpected amount.',
        HttpStatus.BAD_GATEWAY,
      );
    }
    await this.prisma.payment.create({
      data: {
        id: paymentId,
        companyId,
        userId: user.id,
        kind: input.kind,
        planId,
        creditPackId,
        description,
        listPricePaise: quote.listPricePaise,
        adjustmentPaise: quote.adjustmentPaise,
        taxablePaise: quote.taxablePaise,
        gstPaise: quote.gstPaise,
        amountPaise: quote.totalPaise,
        razorpayOrderId: order.id,
        details: { ...details, buyer } as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      paymentId,
      razorpayOrderId: order.id,
      razorpayKeyId: this.razorpay.keyId,
      amountPaise: quote.totalPaise,
      currency: 'INR',
      description,
      quote,
      prefill: {
        name: account.name,
        email: account.email,
        contact: account.phone ?? company.phone,
      },
      companyName: company.name,
    };
  }

  /**
   * Checkout's success handler. A valid signature proves the browser really completed this
   * order, so we record the Razorpay payment id; fulfilment still waits for Razorpay itself.
   */
  async verifyCheckout(
    user: AuthUser,
    paymentId: string,
    input: VerifyPayment,
  ): Promise<PaymentStatusView> {
    const payment = await this.owned(user, paymentId);
    const valid =
      input.razorpayOrderId === payment.razorpayOrderId &&
      this.razorpay.verifyCheckout({
        orderId: input.razorpayOrderId,
        paymentId: input.razorpayPaymentId,
        signature: input.razorpaySignature,
      });
    if (!valid) {
      this.logger.warn({ paymentId, userId: user.id }, 'Invalid checkout signature');
      throw new AppException(
        ERROR_CODES.PAYMENT_SIGNATURE_INVALID,
        'We could not verify this payment. If money was deducted, it will be confirmed or refunded automatically.',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.prisma.payment.updateMany({
      where: { id: paymentId, razorpayPaymentId: null },
      data: { razorpayPaymentId: input.razorpayPaymentId },
    });
    await this.prisma.payment.update({
      where: { id: paymentId },
      data: { checkoutReturnedAt: new Date() },
    });
    return this.status(user, paymentId);
  }

  /**
   * Polled by the checkout page. If the webhook is late (more than 10 s after Checkout
   * returned), ask Razorpay directly, at most once every 10 s per payment.
   */
  async status(user: AuthUser, paymentId: string): Promise<PaymentStatusView> {
    let payment = await this.owned(user, paymentId);
    const late =
      payment.status === PaymentStatus.CREATED &&
      payment.checkoutReturnedAt &&
      Date.now() - payment.checkoutReturnedAt.getTime() > 10_000;
    if (late && this.razorpay.enabled) {
      const lock = await this.redis.client
        .set(`lock:payment-reconcile:${paymentId}`, '1', 'EX', 10, 'NX')
        .catch(() => 'OK');
      if (lock === 'OK') {
        await this.reconcile(paymentId).catch((error: Error) =>
          this.logger.warn({ paymentId, err: error.message }, 'Reconcile failed'),
        );
        payment = await this.owned(user, paymentId);
      }
    }
    return {
      id: payment.id,
      status: payment.status,
      kind: payment.kind,
      description: payment.description,
      amountPaise: payment.amountPaise,
      paidAt: payment.paidAt?.toISOString() ?? null,
      failureReason: payment.failureReason,
      invoiceId: payment.invoices[0]?.id ?? null,
    };
  }

  /** Server-to-server check with Razorpay (webhook fallback). */
  async reconcile(paymentId: string): Promise<ApplyResult> {
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { razorpayOrderId: true, razorpayPaymentId: true },
    });
    const candidates = payment.razorpayPaymentId
      ? [await this.razorpay.fetchPayment(payment.razorpayPaymentId)]
      : await this.razorpay.fetchOrderPayments(payment.razorpayOrderId);
    // A captured attempt wins over earlier failed attempts on the same order.
    const best =
      candidates.find((p) => p.status === 'captured') ??
      candidates.find((p) => p.status === 'authorized') ??
      candidates[candidates.length - 1];
    return best ? this.applyPayment(best, 'reconcile') : 'pending';
  }

  /* ───────────── webhook ───────────── */

  /**
   * Razorpay webhook. Signature checked over the raw body; each event id is processed once
   * (PaymentEvent). Unknown orders and event types are acknowledged so Razorpay stops
   * retrying; unexpected errors return 500 so it retries (for up to 24 hours).
   */
  async handleWebhook(rawBody: Buffer | undefined, signature: string, eventId: string) {
    if (!rawBody || !signature || !this.razorpay.verifyWebhook(rawBody, signature)) {
      throw new AppException(
        ERROR_CODES.WEBHOOK_SIGNATURE_INVALID,
        'Invalid webhook signature.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const event = JSON.parse(rawBody.toString('utf8')) as {
      event: string;
      payload?: {
        payment?: { entity: RazorpayPayment };
        refund?: { entity: RazorpayRefund };
      };
    };
    const id = eventId || `${event.event}:${signature.slice(0, 32)}`;

    const existing = await this.prisma.paymentEvent.findUnique({ where: { eventId: id } });
    if (existing?.processedAt) return { status: 'duplicate' as const };
    if (!existing) {
      await this.prisma.paymentEvent
        .create({ data: { eventId: id, type: event.event } })
        .catch((error: unknown) => {
          // A concurrent delivery of the same event: let that one finish.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new AppException(ERROR_CODES.CONFLICT, 'Event in progress.', HttpStatus.CONFLICT);
          }
          throw error;
        });
    }

    let paymentId: string | null = null;
    try {
      const entity = event.payload?.payment?.entity;
      const refund = event.payload?.refund?.entity;
      switch (event.event) {
        case 'payment.authorized':
        case 'payment.captured':
        case 'payment.failed':
        case 'order.paid':
          if (entity) {
            paymentId = await this.localPaymentId(entity);
            await this.applyPayment(entity, 'webhook');
          }
          break;
        case 'refund.processed':
        case 'refund.failed':
          if (refund) paymentId = await this.applyRefundEvent(refund);
          break;
        default:
          break;
      }
      await this.prisma.paymentEvent.update({
        where: { eventId: id },
        data: { processedAt: new Date(), paymentId, error: null },
      });
      return { status: 'processed' as const };
    } catch (error) {
      await this.prisma.paymentEvent
        .update({
          where: { eventId: id },
          data: { paymentId, error: (error as Error).message.slice(0, 500) },
        })
        .catch(() => undefined);
      throw error;
    }
  }

  private async localPaymentId(entity: RazorpayPayment): Promise<string | null> {
    if (!entity.order_id) return null;
    const payment = await this.prisma.payment.findUnique({
      where: { razorpayOrderId: entity.order_id },
      select: { id: true },
    });
    return payment?.id ?? null;
  }

  /* ───────────── applying Razorpay's state ───────────── */

  /** Single entry point for webhook and reconcile: idempotent. */
  async applyPayment(rp: RazorpayPayment, source: 'webhook' | 'reconcile'): Promise<ApplyResult> {
    if (!rp.order_id) return 'pending';
    const payment = await this.prisma.payment.findUnique({
      where: { razorpayOrderId: rp.order_id },
      select: { id: true, status: true, amountPaise: true, currency: true },
    });
    if (!payment) {
      this.logger.warn({ orderId: rp.order_id, source }, 'Razorpay payment for an unknown order');
      return 'pending';
    }
    if (payment.status !== PaymentStatus.CREATED && payment.status !== PaymentStatus.FAILED) {
      return 'already';
    }
    if (rp.amount !== payment.amountPaise || rp.currency !== payment.currency) {
      const reason = `Amount mismatch: Razorpay ${rp.currency} ${rp.amount}, expected ${payment.amountPaise}`;
      this.logger.error({ paymentId: payment.id, source }, reason);
      Sentry.captureMessage(`Payment amount mismatch (${payment.id})`, 'error');
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { failureReason: reason },
      });
      return 'mismatch';
    }

    switch (rp.status) {
      case 'authorized':
        // Accounts set to manual capture: capture now; the captured event fulfils.
        await this.razorpay.capturePayment(rp.id, payment.amountPaise).catch((error: Error) => {
          this.logger.warn({ paymentId: payment.id, err: error.message }, 'Capture failed');
        });
        return 'pending';
      case 'captured':
        return (await this.fulfil(payment.id, rp)) ? 'fulfilled' : 'already';
      case 'failed': {
        const failed = await this.prisma.payment.updateMany({
          where: { id: payment.id, status: PaymentStatus.CREATED },
          data: {
            status: PaymentStatus.FAILED,
            failedAt: new Date(),
            failureReason: rp.error_description ?? 'Payment failed',
          },
        });
        return failed.count === 1 ? 'failed' : 'already';
      }
      default:
        return 'pending';
    }
  }

  /** Grants what was bought, issues the invoice; exactly once per payment. */
  private async fulfil(paymentId: string, rp: RazorpayPayment): Promise<boolean> {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: { in: [PaymentStatus.CREATED, PaymentStatus.FAILED] } },
        data: {
          status: PaymentStatus.PAID,
          razorpayPaymentId: rp.id,
          method: rp.method,
          paidAt: now,
          failedAt: null,
          failureReason: null,
        },
      });
      if (claimed.count !== 1) return null;

      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        include: { plan: true, creditPack: true },
      });
      let line: string;
      let summary: { title: string; body: string };

      if (payment.kind === PaymentKind.PLAN && payment.plan) {
        const plan = payment.plan;
        const { term } = await this.entitlements.current(payment.companyId, now, tx);
        // Terms are dated at payment time, not order time.
        let startsAt = now;
        if (term && term.planId === plan.id) {
          const latest = await tx.subscription.findFirst({
            where: {
              companyId: payment.companyId,
              status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
              endsAt: { gt: now },
            },
            orderBy: { endsAt: 'desc' },
          });
          startsAt = latest?.endsAt ?? now; // renewal: after the last paid day
        } else if (term) {
          // Upgrade: the old term stops now and its unspent credits go away.
          await tx.subscription.update({
            where: { id: term.id },
            data: { status: SubscriptionStatus.UPGRADED, endedAt: now },
          });
          await this.entitlements.revokeLots(
            tx,
            { subscriptionId: term.id },
            CreditReason.EXPIRY,
            `${term.plan.name} plan replaced by ${plan.name}`,
          );
        }
        const endsAt = new Date(startsAt.getTime() + plan.durationDays * DAY_MS);
        const scheduled = startsAt > now;
        const subscription = await tx.subscription.create({
          data: {
            companyId: payment.companyId,
            planId: plan.id,
            paymentId: payment.id,
            status: scheduled ? SubscriptionStatus.SCHEDULED : SubscriptionStatus.ACTIVE,
            startsAt,
            endsAt,
          },
        });
        // Plan credits arrive monthly (ADR-0015): month 1 now, the rest from the worker. A
        // renewal's first month arrives when it starts.
        let firstMonth = 0;
        if (!scheduled) {
          firstMonth = await this.entitlements.grantInstalment(
            tx,
            { id: subscription.id, companyId: payment.companyId, endsAt, plan },
            1,
            payment.id,
          );
          await this.entitlements.syncCompanyPlan(tx, payment.companyId, now);
        }
        line = `${plan.name} membership plan (${dateText(startsAt)} to ${dateText(endsAt)})`;
        summary = scheduled
          ? {
              title: `${plan.name} plan renewed`,
              body: `Your renewal starts on ${dateText(startsAt)} and runs until ${dateText(endsAt)}. Its lead credits arrive monthly from then.`,
            }
          : {
              title: `Your ${plan.name} plan is active`,
              body: `It runs until ${dateText(endsAt)}: up to ${plan.productLimit} products and ${plan.creditsPerTerm} lead credits a year, arriving monthly (${firstMonth} added today)${plan.featuredSlots ? `, plus ${plan.featuredSlots} featured products` : ''}.`,
            };
      } else if (payment.kind === PaymentKind.CREDIT_PACK && payment.creditPack) {
        const pack = payment.creditPack;
        await this.entitlements.grant(tx, {
          companyId: payment.companyId,
          amount: pack.credits,
          reason: CreditReason.PACK_PURCHASE,
          paymentId: payment.id,
          note: pack.name,
        });
        line = `${pack.name}: ${pack.credits} lead credits`;
        summary = {
          title: `${pack.credits} lead credits added`,
          body: `Use them to unlock buyers' contact details on buy leads. Pack credits never expire.`,
        };
      } else {
        throw new Error(`Payment ${paymentId} has nothing to fulfil`);
      }

      const invoice = await this.invoices.issueForPayment(tx, payment, { description: line }, now);
      const owner = await tx.company.findUniqueOrThrow({
        where: { id: payment.companyId },
        select: { ownerId: true },
      });
      return {
        invoiceId: invoice.id,
        ownerId: owner.ownerId,
        summary,
        amount: payment.amountPaise,
      };
    });

    if (!result) return false;
    this.logger.log({ paymentId, razorpayPaymentId: rp.id }, 'Payment fulfilled');
    await this.afterDocument(result.invoiceId, result.ownerId, {
      ...result.summary,
      body: `${result.summary.body} Paid ${rupees(result.amount)}; your GST invoice is attached to the email and in your dashboard.`,
    });
    await this.cms.invalidateHome(); // premium badges appear on supplier cards
    return true;
  }

  /** Queue the PDF email and an in-app notice. Failures never undo a fulfilled payment. */
  private async afterDocument(
    invoiceId: string,
    ownerId: string,
    notice: { title: string; body: string },
  ): Promise<void> {
    const job: InvoiceEmailJob = { invoiceId };
    await this.jobs
      .enqueue(QUEUE_NAMES.BILLING, JOB_NAMES.BILLING_INVOICE_EMAIL, job, {
        jobId: `invoice-${invoiceId}`,
      })
      .catch((error: Error) =>
        this.logger.error({ invoiceId, err: error.message }, 'Could not queue invoice email'),
      );
    // The email itself carries the PDF; in-app only here.
    await this.notifications.notify({
      userId: ownerId,
      type: 'BILLING',
      title: notice.title,
      body: notice.body,
      link: '/seller/billing',
      inAppOnly: true,
    });
  }

  /* ───────────── refunds (admin) ───────────── */

  async refund(adminId: string, paymentId: string, input: RefundInput) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { refunds: { where: { status: { not: RefundStatus.FAILED } } } },
    });
    if (!payment) throw this.notFound(ERROR_CODES.PAYMENT_NOT_FOUND, 'Payment not found.');
    if (
      !payment.razorpayPaymentId ||
      (payment.status !== PaymentStatus.PAID && payment.status !== PaymentStatus.PARTIALLY_REFUNDED)
    ) {
      throw new AppException(
        ERROR_CODES.REFUND_NOT_ALLOWED,
        'Only paid payments can be refunded.',
        HttpStatus.CONFLICT,
      );
    }
    const reserved = payment.refunds.reduce((sum, r) => sum + r.amountPaise, 0);
    const refundable = payment.amountPaise - reserved;
    const amount = input.amountPaise ?? refundable;
    if (amount <= 0 || amount > refundable) {
      throw new AppException(
        ERROR_CODES.REFUND_NOT_ALLOWED,
        `At most ${rupees(Math.max(0, refundable))} can still be refunded.`,
        HttpStatus.CONFLICT,
        [{ path: 'amountPaise', message: 'Too much' }],
      );
    }
    const full = reserved === 0 && amount === payment.amountPaise;
    const refund = await this.prisma.refund.create({
      data: {
        paymentId,
        amountPaise: amount,
        reason: input.reason,
        revokes: full,
        createdById: adminId,
      },
    });

    let remote: RazorpayRefund;
    try {
      remote = await this.razorpay.refund({
        paymentId: payment.razorpayPaymentId,
        amountPaise: amount,
        receipt: refund.id,
        notes: { refundId: refund.id, paymentId },
      });
    } catch (error) {
      await this.prisma.refund.update({
        where: { id: refund.id },
        data: {
          status: RefundStatus.FAILED,
          failureReason: (error as Error).message.slice(0, 300),
        },
      });
      throw error;
    }
    await this.prisma.refund.update({
      where: { id: refund.id },
      data: { razorpayRefundId: remote.id },
    });
    if (remote.status === 'processed') await this.applyRefundProcessed(refund.id);
    if (remote.status === 'failed') {
      await this.prisma.refund.update({
        where: { id: refund.id },
        data: { status: RefundStatus.FAILED, failureReason: 'Rejected by Razorpay' },
      });
    }
    return { refundId: refund.id, full };
  }

  private async applyRefundEvent(remote: RazorpayRefund): Promise<string | null> {
    const notes = Array.isArray(remote.notes) ? {} : (remote.notes ?? {});
    const refund = await this.prisma.refund.findFirst({
      where: {
        OR: [{ razorpayRefundId: remote.id }, ...(notes.refundId ? [{ id: notes.refundId }] : [])],
      },
      select: { id: true, paymentId: true },
    });
    if (!refund) {
      // Refunded from the Razorpay dashboard: still reflect it, never silently ignore money.
      const payment = await this.prisma.payment.findUnique({
        where: { razorpayPaymentId: remote.payment_id },
        select: { id: true },
      });
      if (!payment) return null;
      const created = await this.prisma.refund.create({
        data: {
          paymentId: payment.id,
          amountPaise: remote.amount,
          razorpayRefundId: remote.id,
          reason: 'Refunded in the Razorpay dashboard',
        },
      });
      if (remote.status === 'processed') await this.applyRefundProcessed(created.id);
      return payment.id;
    }
    await this.prisma.refund.updateMany({
      where: { id: refund.id, razorpayRefundId: null },
      data: { razorpayRefundId: remote.id },
    });
    if (remote.status === 'processed') await this.applyRefundProcessed(refund.id);
    else if (remote.status === 'failed') {
      await this.prisma.refund.updateMany({
        where: { id: refund.id, status: RefundStatus.PENDING },
        data: { status: RefundStatus.FAILED, failureReason: 'Failed at Razorpay' },
      });
    }
    return refund.paymentId;
  }

  /** PENDING → PROCESSED once: money back, credit note, and revocation for full refunds. */
  private async applyRefundProcessed(refundId: string): Promise<void> {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refund.updateMany({
        where: { id: refundId, status: RefundStatus.PENDING },
        data: { status: RefundStatus.PROCESSED, processedAt: now },
      });
      if (claimed.count !== 1) return null;
      const refund = await tx.refund.findUniqueOrThrow({
        where: { id: refundId },
        include: { payment: { include: { plan: true, subscription: true, company: true } } },
      });
      const payment = refund.payment;
      const refunded = payment.refundedPaise + refund.amountPaise;
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          refundedPaise: refunded,
          status:
            refunded >= payment.amountPaise
              ? PaymentStatus.REFUNDED
              : PaymentStatus.PARTIALLY_REFUNDED,
        },
      });

      let revoked = '';
      if (refund.revokes) {
        if (payment.kind === PaymentKind.PLAN && payment.subscription) {
          const sub = payment.subscription;
          if (
            sub.status === SubscriptionStatus.ACTIVE ||
            sub.status === SubscriptionStatus.SCHEDULED
          ) {
            await tx.subscription.update({
              where: { id: sub.id },
              data: { status: SubscriptionStatus.REFUNDED, endedAt: now },
            });
            await this.entitlements.syncCompanyPlan(tx, payment.companyId, now);
            revoked = ` The ${payment.plan?.name ?? ''} plan has ended.`;
          }
          await this.entitlements.revokeLots(
            tx,
            { subscriptionId: sub.id },
            CreditReason.REFUND_REVERSAL,
            'Plan refunded',
          );
        } else if (payment.kind === PaymentKind.CREDIT_PACK) {
          const removed = await this.entitlements.revokeLots(
            tx,
            { paymentId: payment.id, reason: CreditReason.PACK_PURCHASE },
            CreditReason.REFUND_REVERSAL,
            'Credit pack refunded',
          );
          revoked = ` ${removed} unused credits were removed.`;
        }
      }
      const note = await this.invoices.issueCreditNote(
        tx,
        { refundId, amountPaise: refund.amountPaise, paymentId: payment.id },
        now,
      );
      return { note, ownerId: payment.company.ownerId, amount: refund.amountPaise, revoked };
    });
    if (!result) return;
    if (result.note) {
      await this.afterDocument(result.note.id, result.ownerId, {
        title: `Refund of ${rupees(result.amount)} processed`,
        body: `It reaches your account in 5–7 working days.${result.revoked} Credit note ${result.note.number} is in your dashboard.`,
      });
    }
    await this.cms.invalidateHome();
  }

  /* ───────────── lists ───────────── */

  async listForCompany(companyId: string, page: PageRequest) {
    const where: Prisma.PaymentWhereInput = { companyId };
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: PAYMENT_ROW_SELECT,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { items: rows.map(toPaymentRow), total };
  }

  async adminList(
    query: AdminPaymentQuery,
    page: PageRequest,
  ): Promise<{ items: AdminPaymentRow[]; total: number }> {
    const where: Prisma.PaymentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.q
        ? {
            OR: [
              { company: { name: { contains: query.q, mode: 'insensitive' } } },
              { razorpayOrderId: query.q },
              { razorpayPaymentId: query.q },
              { id: query.q },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: PAYMENT_ROW_SELECT,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        ...toPaymentRow(row),
        company: row.company,
        razorpayOrderId: row.razorpayOrderId,
        razorpayPaymentId: row.razorpayPaymentId,
      })),
      total,
    };
  }

  async adminDetail(id: string): Promise<AdminPaymentDetail> {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      select: {
        ...PAYMENT_ROW_SELECT,
        listPricePaise: true,
        adjustmentPaise: true,
        taxablePaise: true,
        gstPaise: true,
        failureReason: true,
        user: { select: { id: true, name: true, email: true } },
        subscription: { include: { plan: { select: { code: true, name: true } } } },
        refunds: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!payment) throw this.notFound(ERROR_CODES.PAYMENT_NOT_FOUND, 'Payment not found.');
    const [invoices, events] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { paymentId: id },
        orderBy: { issuedAt: 'asc' },
        select: {
          id: true,
          number: true,
          type: true,
          issuedAt: true,
          taxablePaise: true,
          cgstPaise: true,
          sgstPaise: true,
          igstPaise: true,
          totalPaise: true,
          lines: true,
          originalInvoice: { select: { number: true } },
        },
      }),
      this.prisma.paymentEvent.findMany({
        where: { paymentId: id },
        orderBy: { createdAt: 'asc' },
        take: 50,
        select: { type: true, createdAt: true, processedAt: true, error: true },
      }),
    ]);
    const reserved = payment.refunds
      .filter((r) => r.status !== RefundStatus.FAILED)
      .reduce((sum, r) => sum + r.amountPaise, 0);
    const sub = payment.subscription;
    return {
      ...toPaymentRow(payment),
      company: payment.company,
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId: payment.razorpayPaymentId,
      listPricePaise: payment.listPricePaise,
      adjustmentPaise: payment.adjustmentPaise,
      taxablePaise: payment.taxablePaise,
      gstPaise: payment.gstPaise,
      failureReason: payment.failureReason,
      refundablePaise:
        payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.PARTIALLY_REFUNDED
          ? Math.max(0, payment.amountPaise - reserved)
          : 0,
      payer: payment.user,
      subscription: sub
        ? {
            id: sub.id,
            planCode: sub.plan.code,
            planName: sub.plan.name,
            status: sub.status,
            startsAt: sub.startsAt.toISOString(),
            endsAt: sub.endsAt.toISOString(),
          }
        : null,
      invoices: invoices.map(toInvoiceRow),
      refunds: payment.refunds.map((r) => ({
        id: r.id,
        amountPaise: r.amountPaise,
        status: r.status,
        reason: r.reason,
        revokes: r.revokes,
        razorpayRefundId: r.razorpayRefundId,
        failureReason: r.failureReason,
        createdAt: r.createdAt.toISOString(),
        processedAt: r.processedAt?.toISOString() ?? null,
      })),
      events: events.map((e) => ({
        type: e.type,
        createdAt: e.createdAt.toISOString(),
        processedAt: e.processedAt?.toISOString() ?? null,
        error: e.error,
      })),
    };
  }

  /* ───────────── helpers ───────────── */

  private requireCompany(user: AuthUser): string {
    if (!user.companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Create your company profile before buying a plan.',
        HttpStatus.FORBIDDEN,
      );
    }
    return user.companyId;
  }

  private async owned(user: AuthUser, paymentId: string) {
    const companyId = this.requireCompany(user);
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, companyId },
      include: {
        invoices: { where: { type: InvoiceType.INVOICE }, select: { id: true }, take: 1 },
      },
    });
    if (!payment) throw this.notFound(ERROR_CODES.PAYMENT_NOT_FOUND, 'Payment not found.');
    return payment;
  }

  private notFound(code: string, message: string) {
    return new AppException(code, message, HttpStatus.NOT_FOUND);
  }
}
