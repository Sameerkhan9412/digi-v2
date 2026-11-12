import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  BILLING_RULES,
  CACHE_KEYS,
  creditInstalments,
  dueInstalments,
  DEFAULT_JOB_OPTIONS,
  formatPaise,
  type InvoiceEmailJob,
  JOB_NAMES,
  QUEUE_NAMES,
} from '@digimart/shared';
import {
  invoiceDocumentFromRecord,
  invoiceFilename,
  renderInvoicePdf,
} from '@digimart/shared/server';
import {
  CreditReason,
  InvoiceType,
  Prisma,
  ProductStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { reportJobFailure } from '../common/report-failure';
import { ENV, type WorkerEnv } from '../config/env';
import { MailerService } from '../email/mailer.service';
import { notificationEmail } from '../email/templates';
import { NotificationDispatcher } from '../notifications/dispatcher';
import { PrismaService } from '../prisma/prisma.service';
import { RedisConnection } from '../redis/redis-connection';
import { daysLeft, dueReminder, thresholdsCovered } from './billing-rules';

const SCHEDULER_ID = 'daily-billing';
const DAY_MS = 24 * 3600 * 1000;
const dateText = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(date);

export interface DailyReport {
  activated: number;
  /** Monthly plan-credit instalments granted. */
  instalments: number;
  expired: number;
  downgraded: number;
  reminders: number;
  creditLotsExpired: number;
}

/**
 * Billing side effects (ADR-0014): GST invoice emails with the PDF attached, and a daily run
 * that starts paid renewals, ends expired terms (back to the free plan's limits), sends expiry
 * reminders 15, 7 and 1 days ahead, and expires plan credits. Limits themselves are enforced by
 * the API from the term dates, so a late run never gives anyone extra time.
 */
@Injectable()
export class BillingProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingProcessor.name);
  private worker?: Worker;
  private queue?: Queue;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  onModuleInit(): void {
    this.queue = new Queue(QUEUE_NAMES.BILLING, {
      connection: this.redis.client,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    this.worker = new Worker(
      QUEUE_NAMES.BILLING,
      async (job: Job) => {
        switch (job.name) {
          case JOB_NAMES.BILLING_INVOICE_EMAIL:
            return this.sendInvoice((job.data as InvoiceEmailJob).invoiceId);
          case JOB_NAMES.BILLING_DAILY:
            return this.runDaily(new Date());
          default:
            throw new UnrecoverableError(`Unknown job "${job.name}"`);
        }
      },
      { connection: this.redis.client, concurrency: 2 },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        { jobId: job?.id, name: job?.name, err: error.message },
        'Billing job failed',
      ),
    );
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.BILLING, job, error));
    this.worker.on('error', (error) => this.logger.warn(`Billing worker error: ${error.message}`));
    void this.queue
      .upsertJobScheduler(
        SCHEDULER_ID,
        { pattern: this.env.BILLING_CRON, tz: 'Asia/Kolkata' },
        { name: JOB_NAMES.BILLING_DAILY, data: {} },
      )
      .then(() => this.logger.log('Daily billing run scheduled'))
      .catch((error: Error) =>
        this.logger.warn(`Could not schedule the daily billing run: ${error.message}`),
      );
    this.logger.log(
      `Listening on queue "${QUEUE_NAMES.BILLING}" (daily: ${this.env.BILLING_CRON} IST)`,
    );
  }

  /* ───────────── invoice emails ───────────── */

  async sendInvoice(invoiceId: string): Promise<'sent' | 'already'> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        originalInvoice: { select: { number: true } },
        payment: { select: { razorpayPaymentId: true, description: true } },
        company: { select: { email: true, owner: { select: { email: true } } } },
      },
    });
    if (!invoice) throw new UnrecoverableError(`Invoice ${invoiceId} not found`);
    if (invoice.emailedAt) return 'already';

    const pdf = await renderInvoicePdf(
      invoiceDocumentFromRecord(invoice, invoice.payment.razorpayPaymentId),
    );
    const credit = invoice.type === InvoiceType.CREDIT_NOTE;
    const to = invoice.company.owner.email;
    const cc =
      invoice.company.email && invoice.company.email.toLowerCase() !== to.toLowerCase()
        ? [invoice.company.email]
        : [];
    const email = notificationEmail({
      subject: credit
        ? `Credit note ${invoice.number} from Digimart 360`
        : `Invoice ${invoice.number} from Digimart 360`,
      title: credit ? 'Your credit note' : 'Thank you for your payment',
      body: credit
        ? `We have refunded part or all of ${invoice.payment.description}. The credit note is attached for your GST records.`
        : `Your GST tax invoice for ${invoice.payment.description} is attached. You can also download it any time from your dashboard.`,
      details: [
        [credit ? 'Credit note' : 'Invoice', invoice.number],
        ['Date', dateText(invoice.issuedAt)],
        [credit ? 'Amount credited' : 'Amount paid', `Rs. ${formatPaise(invoice.totalPaise)}`],
      ],
      ctaLabel: 'Billing and invoices',
      ctaUrl: new URL('/seller/billing', this.env.WEB_URL).toString(),
      webUrl: this.env.WEB_URL,
      mandatory: true,
    });
    await this.mailer.send(to, email, {
      cc,
      attachments: [
        { filename: invoiceFilename(invoice.number), content: pdf, contentType: 'application/pdf' },
      ],
    });
    await this.prisma.invoice.update({ where: { id: invoiceId }, data: { emailedAt: new Date() } });
    return 'sent';
  }

  /* ───────────── daily run ───────────── */

  async runDaily(now: Date): Promise<DailyReport> {
    const report: DailyReport = {
      activated: 0,
      instalments: 0,
      expired: 0,
      downgraded: 0,
      reminders: 0,
      creditLotsExpired: 0,
    };
    const affected = new Set<string>();

    // 1. Renewals whose start has come.
    const starting = await this.prisma.subscription.findMany({
      where: { status: SubscriptionStatus.SCHEDULED, startsAt: { lte: now }, endsAt: { gt: now } },
      select: { id: true, companyId: true },
    });
    for (const sub of starting) {
      const updated = await this.prisma.subscription.updateMany({
        where: { id: sub.id, status: SubscriptionStatus.SCHEDULED },
        data: { status: SubscriptionStatus.ACTIVE },
      });
      report.activated += updated.count;
      affected.add(sub.companyId);
    }

    // 2. Terms that have ended (including scheduled ones never activated in time).
    const ended = await this.prisma.subscription.findMany({
      where: {
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
        endsAt: { lte: now },
      },
      select: { id: true, companyId: true, endsAt: true, plan: { select: { name: true } } },
    });
    const endedPlan = new Map<string, string>();
    for (const sub of ended) {
      const updated = await this.prisma.subscription.updateMany({
        where: {
          id: sub.id,
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
        },
        data: { status: SubscriptionStatus.EXPIRED, endedAt: sub.endsAt },
      });
      if (updated.count) {
        report.expired += 1;
        affected.add(sub.companyId);
        endedPlan.set(sub.companyId, sub.plan.name);
      }
    }

    // 3. Apply each affected company's current plan (premium badge, featured slots, limits).
    for (const companyId of affected) {
      const downgraded = await this.applyCurrentPlan(companyId, now, endedPlan.get(companyId));
      if (downgraded) report.downgraded += 1;
    }

    // 4. Monthly plan credits (ADR-0015): every due instalment of every running term, catching
    // up missed months. (subscription, instalment) is unique, so nothing is granted twice.
    report.instalments = await this.grantMonthlyCredits(now);

    // 5. Reminders 15, 7 and 1 days before the end, unless a renewal is already paid.
    const horizon = new Date(now.getTime() + Math.max(...BILLING_RULES.REMINDER_DAYS) * DAY_MS);
    const ending = await this.prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now, lte: horizon },
      },
      select: {
        id: true,
        companyId: true,
        endsAt: true,
        remindersSent: true,
        plan: { select: { name: true, code: true } },
        company: { select: { ownerId: true } },
      },
    });
    for (const sub of ending) {
      const renewal = await this.prisma.subscription.count({
        where: {
          companyId: sub.companyId,
          status: SubscriptionStatus.SCHEDULED,
          startsAt: { gte: sub.endsAt },
        },
      });
      if (renewal) continue;
      const left = daysLeft(sub.endsAt, now);
      const due = dueReminder(left, sub.remindersSent);
      if (!due) continue;
      // Record first: a crash after this means at worst one missed email, never duplicates.
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: {
          remindersSent: [...new Set([...sub.remindersSent, ...thresholdsCovered(left)])],
        },
      });
      await this.dispatcher.dispatch({
        userId: sub.company.ownerId,
        type: 'BILLING',
        title:
          left <= 1
            ? `Your ${sub.plan.name} plan ends tomorrow`
            : `Your ${sub.plan.name} plan ends in ${left} days`,
        body: `It ends on ${dateText(sub.endsAt)}. Renew now to keep your product limit, lead credits and featured listings. Renewing adds a full year after your current end date, so you lose nothing by renewing early.`,
        link: `/pricing?renew=${sub.plan.code}`,
        ctaLabel: 'Renew plan',
      });
      report.reminders += 1;
    }

    // 6. Expire plan credits whose term is over.
    const lots = await this.prisma.creditTransaction.findMany({
      where: { amount: { gt: 0 }, remaining: { gt: 0 }, expiresAt: { lte: now } },
      select: { id: true, companyId: true, remaining: true },
      take: 5000,
    });
    for (const lot of lots) {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.creditTransaction.updateMany({
          where: { id: lot.id, remaining: lot.remaining },
          data: { remaining: 0 },
        });
        if (claimed.count === 1) {
          await tx.creditTransaction.create({
            data: {
              companyId: lot.companyId,
              amount: -lot.remaining,
              reason: CreditReason.EXPIRY,
              lotId: lot.id,
              note: 'Plan credits expired',
            },
          });
          report.creditLotsExpired += 1;
        }
      });
    }

    // Tiers and badges changed: the cached homepage (featured products, brands) must follow.
    if (affected.size > 0) {
      await this.redis.client.del(CACHE_KEYS.HOME).catch(() => undefined);
    }
    this.logger.log(report, 'Daily billing run finished');
    return report;
  }

  /**
   * Brings a company in line with the plan it has now. When it has dropped to the free plan:
   * premium badge off, featured products beyond the free slots unfeatured, and live products
   * beyond the free limit moved to drafts (the most recently published first). Returns true if
   * the company is now on the free plan.
   */
  private async applyCurrentPlan(companyId: string, now: Date, endedPlanName?: string) {
    const term = await this.prisma.subscription.findFirst({
      where: {
        companyId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      include: { plan: true },
    });
    const plan = term?.plan ??
      (await this.prisma.plan.findUnique({ where: { code: BILLING_RULES.FREE_PLAN_CODE } })) ?? {
        name: 'Free',
        productLimit: 25,
        featuredSlots: 0,
        premiumBadge: false,
        tier: 0,
      };

    const company = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        isPremium: plan.premiumBadge,
        planTier: plan.tier,
        planName: plan.tier > 0 ? plan.name : null,
      },
      select: { ownerId: true },
    });
    if (term) return false;

    const featured = await this.prisma.product.findMany({
      where: { companyId, isFeatured: true },
      orderBy: { updatedAt: 'asc' },
      select: { id: true },
    });
    const unfeature = featured.slice(plan.featuredSlots).map((p) => p.id);
    if (unfeature.length) {
      await this.prisma.product.updateMany({
        where: { id: { in: unfeature } },
        data: { isFeatured: false },
      });
    }

    const live = await this.prisma.product.findMany({
      where: { companyId, status: { in: [ProductStatus.ACTIVE, ProductStatus.PENDING] } },
      orderBy: [{ publishedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      select: { id: true },
    });
    const toDraft = live.slice(plan.productLimit).map((p) => p.id);
    if (toDraft.length) {
      await this.prisma.product.updateMany({
        where: { id: { in: toDraft } },
        data: { status: ProductStatus.DRAFT, isFeatured: false },
      });
    }

    if (endedPlanName) {
      await this.dispatcher.dispatch({
        userId: company.ownerId,
        type: 'BILLING',
        title: `Your ${endedPlanName} plan has ended`,
        body: [
          `You are now on the ${plan.name} plan: up to ${plan.productLimit} live products.`,
          toDraft.length
            ? `${toDraft.length} of your most recently published products were moved to drafts; they come back with one click after you renew.`
            : '',
          'Your unused plan lead credits have expired; pack credits are kept.',
        ]
          .filter(Boolean)
          .join(' '),
        link: '/pricing',
        ctaLabel: 'Renew or choose a plan',
      });
    }
    return true;
  }

  /** Grants every due monthly instalment; returns how many were granted. */
  async grantMonthlyCredits(now: Date): Promise<number> {
    const terms = await this.prisma.subscription.findMany({
      where: {
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: {
        id: true,
        companyId: true,
        paymentId: true,
        startsAt: true,
        endsAt: true,
        plan: { select: { name: true, creditsPerTerm: true, durationDays: true } },
        company: { select: { ownerId: true } },
      },
    });
    if (terms.length === 0) return 0;
    const granted = await this.prisma.creditTransaction.findMany({
      where: { subscriptionId: { in: terms.map((t) => t.id) }, instalment: { not: null } },
      select: { subscriptionId: true, instalment: true },
    });
    const byTerm = new Map<string, number[]>();
    for (const row of granted) {
      byTerm.set(row.subscriptionId!, [
        ...(byTerm.get(row.subscriptionId!) ?? []),
        row.instalment!,
      ]);
    }

    let count = 0;
    for (const term of terms) {
      if (term.plan.creditsPerTerm <= 0) continue;
      const due = dueInstalments(
        term.startsAt,
        term.endsAt,
        term.plan.durationDays,
        byTerm.get(term.id) ?? [],
        now,
      );
      const amounts = creditInstalments(term.plan.creditsPerTerm, term.plan.durationDays);
      let added = 0;
      for (const n of due) {
        const amount = amounts[n - 1] ?? 0;
        if (amount <= 0) continue;
        try {
          await this.prisma.creditTransaction.create({
            data: {
              companyId: term.companyId,
              amount,
              remaining: amount,
              reason: CreditReason.PLAN_GRANT,
              expiresAt: term.endsAt,
              subscriptionId: term.id,
              instalment: n,
              paymentId: term.paymentId,
              note: `${term.plan.name} plan, month ${n}`,
            },
          });
          added += amount;
          count += 1;
        } catch (error) {
          // Granted concurrently (the API grants month 1 at payment): nothing to do.
          if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
            throw error;
          }
        }
      }
      if (added > 0) {
        await this.dispatcher.dispatch({
          userId: term.company.ownerId,
          type: 'BILLING',
          title: `${added} lead credits added`,
          body: `This month's ${term.plan.name} plan credits are in your account. Use them to unlock buyers' contact details on buy leads.`,
          link: '/seller/leads',
          ctaLabel: 'Browse buy leads',
          inAppOnly: true,
        });
      }
    }
    return count;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
