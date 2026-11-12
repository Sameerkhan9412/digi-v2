import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminCreditPack,
  type AdminPlan,
  BILLING_RULES,
  type BillingSummary,
  type CompanyCredits,
  type createCreditPackSchema,
  type createPlanSchema,
  type CreditPackView,
  type CreditTransactionView,
  ERROR_CODES,
  creditInstalments,
  gstBreakdown,
  instalmentDueAt,
  type Pricing,
  type updateCreditPackSchema,
  type updatePlanSchema,
} from '@digimart/shared';
import {
  type CreditPack,
  CreditReason,
  PaymentStatus,
  Prisma,
  SubscriptionStatus,
} from '@prisma/client';
import { type z } from 'zod';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { EntitlementsService, type TermWithPlan, toPlanView } from './entitlements.service';
import { RazorpayClient } from './razorpay.client';

const DAY_MS = 24 * 3600 * 1000;

function toPackView(pack: CreditPack): CreditPackView {
  return {
    code: pack.code,
    name: pack.name,
    credits: pack.credits,
    pricePaise: pack.pricePaise,
    totalPaise: gstBreakdown(pack.pricePaise, false).totalPaise,
    perCreditPaise: Math.round(pack.pricePaise / pack.credits),
  };
}

const term = (sub: TermWithPlan) => ({
  id: sub.id,
  planCode: sub.plan.code,
  planName: sub.plan.name,
  status: sub.status,
  startsAt: sub.startsAt.toISOString(),
  endsAt: sub.endsAt.toISOString(),
});

const creditSelect = {
  id: true,
  amount: true,
  reason: true,
  remaining: true,
  expiresAt: true,
  note: true,
  requirementId: true,
  createdAt: true,
} satisfies Prisma.CreditTransactionSelect;

const uniqueCode = (error: unknown, what: string) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new AppException(
      ERROR_CODES.SLUG_TAKEN,
      `That ${what} code is already used.`,
      HttpStatus.CONFLICT,
      [{ path: 'code', message: 'Already used' }],
    );
  }
  return error;
};

/** Plans, packs, the seller's billing summary and the credit ledger views (ADR-0014). */
@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly razorpay: RazorpayClient,
  ) {}

  async pricing(): Promise<Pricing> {
    const [plans, packs] = await Promise.all([
      this.prisma.plan.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { pricePaise: 'asc' }],
      }),
      this.prisma.creditPack.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { credits: 'asc' }],
      }),
    ]);
    return {
      plans: plans.map(toPlanView),
      packs: packs.map(toPackView),
      gstPercent: BILLING_RULES.GST_RATE_BPS / 100,
      creditsPerUnlock: BILLING_RULES.CREDITS_PER_UNLOCK,
    };
  }

  async summary(companyId: string, now = new Date()): Promise<BillingSummary> {
    const { plan, term: current, renewal } = await this.entitlements.current(companyId, now);
    const soon = new Date(now.getTime() + 30 * DAY_MS);
    const [products, featured, balance, expiring] = await Promise.all([
      this.prisma.product.count({ where: { companyId } }),
      this.prisma.product.count({ where: { companyId, isFeatured: true } }),
      this.entitlements.balance(companyId, now),
      this.prisma.creditTransaction.groupBy({
        by: ['expiresAt'],
        where: { companyId, remaining: { gt: 0 }, expiresAt: { gt: now, lte: soon } },
        _sum: { remaining: true },
        orderBy: { expiresAt: 'asc' },
        take: 1,
      }),
    ]);
    const first = expiring[0];
    const next = await this.nextInstalment(current ?? renewal, now);
    return {
      plan: toPlanView(plan),
      subscription: current
        ? {
            ...term(current),
            daysLeft: Math.max(0, Math.ceil((current.endsAt.getTime() - now.getTime()) / DAY_MS)),
          }
        : null,
      renewal: renewal ? term(renewal) : null,
      usage: {
        products: { used: products, limit: this.entitlements.productLimit(plan) },
        featured: { used: featured, limit: plan.featuredSlots },
      },
      credits: {
        balance,
        expiringSoon:
          first?.expiresAt && first._sum.remaining
            ? { amount: first._sum.remaining, expiresAt: first.expiresAt.toISOString() }
            : null,
        next,
      },
      paymentsEnabled: this.razorpay.enabled,
    };
  }

  /** The next monthly plan-credit instalment of a term, or null when none is left. */
  private async nextInstalment(
    sub: TermWithPlan | null,
    now: Date,
  ): Promise<{ amount: number; at: string } | null> {
    if (!sub) return null;
    const granted = await this.prisma.creditTransaction.findMany({
      where: { subscriptionId: sub.id, instalment: { not: null } },
      select: { instalment: true },
    });
    const numbers = granted.map((g) => g.instalment!);
    if (numbers.includes(0)) return null;
    const amounts = creditInstalments(sub.plan.creditsPerTerm, sub.plan.durationDays);
    for (let n = 1; n <= amounts.length; n += 1) {
      if (numbers.includes(n)) continue;
      const at = instalmentDueAt(sub.startsAt, n);
      if (at >= sub.endsAt || !amounts[n - 1]) return null;
      return { amount: amounts[n - 1]!, at: (at < now ? now : at).toISOString() };
    }
    return null;
  }

  async credits(
    companyId: string,
    page: PageRequest,
  ): Promise<{ items: CreditTransactionView[]; total: number }> {
    const where = { companyId };
    const [rows, total] = await Promise.all([
      this.prisma.creditTransaction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: creditSelect,
      }),
      this.prisma.creditTransaction.count({ where }),
    ]);
    const leadIds = [
      ...new Set(rows.map((r) => r.requirementId).filter((id): id is string => !!id)),
    ];
    const leads = leadIds.length
      ? await this.prisma.requirement.findMany({
          where: { id: { in: leadIds } },
          select: { id: true, title: true },
        })
      : [];
    const titles = new Map(leads.map((l) => [l.id, l.title]));
    return {
      items: rows.map((row) => ({
        id: row.id,
        amount: row.amount,
        reason: row.reason,
        remaining: row.remaining,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        note: row.note,
        requirement: row.requirementId
          ? { id: row.requirementId, title: titles.get(row.requirementId) ?? 'Buy lead' }
          : null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
    };
  }

  async companyCredits(companyId: string): Promise<CompanyCredits> {
    const [balance, recent] = await Promise.all([
      this.entitlements.balance(companyId),
      this.credits(companyId, { offset: 0, limit: 20, page: 1 }),
    ]);
    return { balance, transactions: recent.items };
  }

  /** Admin grant (positive) or debit (negative); debits never go below zero. */
  async adjustCredits(
    adminId: string,
    companyId: string,
    input: { amount: number; reason: string; expiresAt?: string },
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (input.amount > 0) {
      await this.entitlements.grant(tx, {
        companyId,
        amount: input.amount,
        reason: CreditReason.ADMIN_GRANT,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        note: input.reason,
        createdById: adminId,
      });
    } else {
      await this.entitlements.spend(tx, {
        companyId,
        amount: -input.amount,
        reason: CreditReason.ADMIN_DEBIT,
        note: input.reason,
        createdById: adminId,
      });
    }
  }

  /* ───────────── admin: plans and packs ───────────── */

  async adminPlans(): Promise<AdminPlan[]> {
    const now = new Date();
    const plans = await this.prisma.plan.findMany({
      orderBy: [{ sortOrder: 'asc' }, { pricePaise: 'asc' }],
      include: {
        _count: {
          select: {
            subscriptions: {
              where: {
                status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
                startsAt: { lte: now },
                endsAt: { gt: now },
              },
            },
          },
        },
      },
    });
    return plans.map((plan) => ({
      ...toPlanView(plan),
      id: plan.id,
      isActive: plan.isActive,
      sortOrder: plan.sortOrder,
      activeSubscribers: plan._count.subscriptions,
      updatedAt: plan.updatedAt.toISOString(),
    }));
  }

  async createPlan(input: z.output<typeof createPlanSchema>) {
    const last = await this.prisma.plan.aggregate({ _max: { sortOrder: true } });
    try {
      return await this.prisma.plan.create({
        data: { ...input, sortOrder: input.sortOrder ?? (last._max.sortOrder ?? 0) + 10 },
      });
    } catch (error) {
      throw uniqueCode(error, 'plan');
    }
  }

  async updatePlan(id: string, input: z.output<typeof updatePlanSchema>) {
    const plan = await this.prisma.plan.findUnique({ where: { id } });
    if (!plan) {
      throw new AppException(ERROR_CODES.PLAN_NOT_FOUND, 'Plan not found.', HttpStatus.NOT_FOUND);
    }
    if (plan.code === BILLING_RULES.FREE_PLAN_CODE && (input.pricePaise ?? 0) > 0) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Some fields are invalid.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'pricePaise', message: 'The free plan must stay free' }],
      );
    }
    if (plan.code === BILLING_RULES.FREE_PLAN_CODE && input.isActive === false) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Some fields are invalid.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'isActive', message: 'The free plan cannot be switched off' }],
      );
    }
    const updated = await this.prisma.plan.update({ where: { id }, data: input });
    if (input.tier !== undefined || input.name !== undefined || input.premiumBadge !== undefined) {
      // Badges, homepage features and search boost follow the plan at once.
      const now = new Date();
      await this.prisma.company.updateMany({
        where: {
          subscriptions: {
            some: {
              planId: id,
              status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
              startsAt: { lte: now },
              endsAt: { gt: now },
            },
          },
        },
        data: {
          planTier: updated.tier,
          planName: updated.tier > 0 ? updated.name : null,
          isPremium: updated.premiumBadge,
        },
      });
    }
    return updated;
  }

  async adminPacks(): Promise<AdminCreditPack[]> {
    const packs = await this.prisma.creditPack.findMany({
      orderBy: [{ sortOrder: 'asc' }, { credits: 'asc' }],
      include: {
        _count: {
          select: {
            payments: {
              where: {
                status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] },
              },
            },
          },
        },
      },
    });
    return packs.map((pack) => ({
      ...toPackView(pack),
      id: pack.id,
      isActive: pack.isActive,
      sortOrder: pack.sortOrder,
      sold: pack._count.payments,
      updatedAt: pack.updatedAt.toISOString(),
    }));
  }

  async createPack(input: z.output<typeof createCreditPackSchema>) {
    const last = await this.prisma.creditPack.aggregate({ _max: { sortOrder: true } });
    try {
      return await this.prisma.creditPack.create({
        data: { ...input, sortOrder: input.sortOrder ?? (last._max.sortOrder ?? 0) + 10 },
      });
    } catch (error) {
      throw uniqueCode(error, 'pack');
    }
  }

  async updatePack(id: string, input: z.output<typeof updateCreditPackSchema>) {
    const exists = await this.prisma.creditPack.findUnique({ where: { id }, select: { id: true } });
    if (!exists) {
      throw new AppException(
        ERROR_CODES.CREDIT_PACK_NOT_FOUND,
        'Credit pack not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.prisma.creditPack.update({ where: { id }, data: input });
  }
}
