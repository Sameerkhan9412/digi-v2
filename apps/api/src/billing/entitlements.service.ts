import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BILLING_RULES,
  ERROR_CODES,
  gstBreakdown,
  creditInstalments,
  instalmentCount,
  type PlanView,
  SELLER_RULES,
} from '@digimart/shared';
import { CreditReason, type Plan, Prisma, ProductStatus, SubscriptionStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

export type TermWithPlan = Prisma.SubscriptionGetPayload<{ include: { plan: true } }>;

export interface Entitlement {
  plan: Plan;
  /** The running paid term, or null on the free plan. */
  term: TermWithPlan | null;
  /** A paid renewal starting when the current term ends. */
  renewal: TermWithPlan | null;
}

/** Statuses that count as paid time (SCHEDULED terms whose start has passed count too). */
const LIVE_STATUSES = [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED];

export function toPlanView(plan: Plan): PlanView {
  return {
    code: plan.code,
    name: plan.name,
    description: plan.description,
    pricePaise: plan.pricePaise,
    totalPaise: gstBreakdown(plan.pricePaise, false).totalPaise,
    durationDays: plan.durationDays,
    productLimit: plan.productLimit,
    creditsPerTerm: plan.creditsPerTerm,
    creditsPerMonth: Math.floor(plan.creditsPerTerm / instalmentCount(plan.durationDays)),
    featuredSlots: plan.featuredSlots,
    premiumBadge: plan.premiumBadge,
    tier: plan.tier,
    features: plan.features,
    isFree: plan.pricePaise === 0,
  };
}

/**
 * What a company may do right now (ADR-0014): its plan, product and featured limits, and its
 * lead-credit balance. The current plan is decided by dates, not by the daily job, so limits
 * change the moment a term ends even if the job runs later.
 */
@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService) {}

  async freePlan(db: Db = this.prisma): Promise<Plan> {
    const plan = await db.plan.findUnique({ where: { code: BILLING_RULES.FREE_PLAN_CODE } });
    if (!plan) {
      // Never block sellers because the seed or an admin removed the free plan.
      return {
        id: 'free',
        code: BILLING_RULES.FREE_PLAN_CODE,
        name: 'Free',
        description: null,
        pricePaise: 0,
        durationDays: 365,
        productLimit: 25,
        creditsPerTerm: 0,
        featuredSlots: 0,
        premiumBadge: false,
        tier: 0,
        features: [],
        isActive: true,
        sortOrder: 0,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      };
    }
    return plan;
  }

  async current(companyId: string, now = new Date(), db: Db = this.prisma): Promise<Entitlement> {
    const terms = await db.subscription.findMany({
      where: { companyId, status: { in: LIVE_STATUSES }, endsAt: { gt: now } },
      orderBy: { startsAt: 'asc' },
      include: { plan: true },
    });
    const term = terms.find((t) => t.startsAt <= now) ?? null;
    const renewal = terms.find((t) => t.startsAt > now) ?? null;
    return { plan: term?.plan ?? (await this.freePlan(db)), term, renewal };
  }

  productLimit(plan: Plan): number {
    return Math.min(plan.productLimit, SELLER_RULES.MAX_PRODUCTS_PER_COMPANY);
  }

  /** Products the company can still add before reaching its plan limit. */
  async productSlotsLeft(companyId: string): Promise<number> {
    const [{ plan }, count] = await Promise.all([
      this.current(companyId),
      this.prisma.product.count({ where: { companyId } }),
    ]);
    return Math.max(0, this.productLimit(plan) - count);
  }

  /** Before creating or duplicating a product (drafts count: they are one click from live). */
  async assertCanAddProduct(companyId: string): Promise<void> {
    const [{ plan }, count] = await Promise.all([
      this.current(companyId),
      this.prisma.product.count({ where: { companyId } }),
    ]);
    const limit = this.productLimit(plan);
    if (count >= limit) {
      throw new AppException(
        ERROR_CODES.PRODUCT_LIMIT_REACHED,
        `Your ${plan.name} plan allows ${limit} products. Upgrade your plan to add more.`,
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /** Before a product goes live (after a plan ends, extra products return to drafts). */
  async assertCanPublish(companyId: string, productId: string | null): Promise<void> {
    const [{ plan }, live] = await Promise.all([
      this.current(companyId),
      this.prisma.product.count({
        where: {
          companyId,
          status: { in: [ProductStatus.ACTIVE, ProductStatus.PENDING] },
          ...(productId ? { id: { not: productId } } : {}),
        },
      }),
    ]);
    const limit = this.productLimit(plan);
    if (live >= limit) {
      throw new AppException(
        ERROR_CODES.PRODUCT_LIMIT_REACHED,
        `Your ${plan.name} plan allows ${limit} live products. Upgrade your plan or unpublish another product.`,
        HttpStatus.FORBIDDEN,
      );
    }
  }

  async assertCanFeature(companyId: string, productId: string): Promise<void> {
    const [{ plan }, featured] = await Promise.all([
      this.current(companyId),
      this.prisma.product.count({
        where: { companyId, isFeatured: true, id: { not: productId } },
      }),
    ]);
    if (featured >= plan.featuredSlots) {
      throw new AppException(
        ERROR_CODES.FEATURED_LIMIT_REACHED,
        plan.featuredSlots === 0
          ? 'Featuring products on the homepage is part of the paid plans.'
          : `Your ${plan.name} plan lets you feature ${plan.featuredSlots} products. Remove one first.`,
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /**
   * Copies the plan in force onto the company (premium badge, tier, badge name), which search,
   * the homepage and cards read without joining subscriptions (ADR-0015). Call after any change
   * to a company's terms, inside the same transaction.
   */
  async syncCompanyPlan(db: Db, companyId: string, now = new Date()): Promise<Plan> {
    const { plan } = await this.current(companyId, now, db);
    await db.company.update({
      where: { id: companyId },
      data: {
        isPremium: plan.premiumBadge,
        planTier: plan.tier,
        planName: plan.tier > 0 ? plan.name : null,
      },
    });
    return plan;
  }

  /**
   * Grants a term's monthly plan-credit instalment (1-based). The (subscription, instalment)
   * pair is unique, so the API and the worker can never grant the same month twice.
   * Returns the amount granted (0 if it already existed).
   */
  async grantInstalment(
    db: Db,
    term: {
      id: string;
      companyId: string;
      endsAt: Date;
      plan: Pick<Plan, 'name' | 'creditsPerTerm' | 'durationDays'>;
    },
    n: number,
    paymentId: string | null = null,
  ): Promise<number> {
    const amount = creditInstalments(term.plan.creditsPerTerm, term.plan.durationDays)[n - 1] ?? 0;
    if (amount <= 0) return 0;
    const exists = await db.creditTransaction.findFirst({
      where: { subscriptionId: term.id, instalment: n },
      select: { id: true },
    });
    if (exists) return 0;
    await db.creditTransaction.create({
      data: {
        companyId: term.companyId,
        amount,
        remaining: amount,
        reason: CreditReason.PLAN_GRANT,
        expiresAt: term.endsAt,
        subscriptionId: term.id,
        instalment: n,
        paymentId,
        note: `${term.plan.name} plan, month ${n}`,
      },
    });
    return amount;
  }

  /* ───────────── lead credits ───────────── */

  async balance(companyId: string, now = new Date(), db: Db = this.prisma): Promise<number> {
    const result = await db.creditTransaction.aggregate({
      where: {
        companyId,
        remaining: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      _sum: { remaining: true },
    });
    return result._sum.remaining ?? 0;
  }

  /** Adds a lot of credits (a plan term, a pack or an admin grant). */
  async grant(
    db: Db,
    input: {
      companyId: string;
      amount: number;
      reason: CreditReason;
      expiresAt?: Date | null;
      paymentId?: string | null;
      subscriptionId?: string | null;
      note?: string | null;
      createdById?: string | null;
    },
  ): Promise<void> {
    if (input.amount <= 0) return;
    await db.creditTransaction.create({
      data: {
        companyId: input.companyId,
        amount: input.amount,
        remaining: input.amount,
        reason: input.reason,
        expiresAt: input.expiresAt ?? null,
        paymentId: input.paymentId ?? null,
        subscriptionId: input.subscriptionId ?? null,
        note: input.note ?? null,
        createdById: input.createdById ?? null,
      },
    });
  }

  /**
   * Spends credits inside the caller's transaction, soonest-expiring lot first. Each lot row is
   * locked while it is decremented, so two simultaneous unlocks can never spend the same
   * credit. Throws INSUFFICIENT_CREDITS (402) and the caller's transaction rolls back.
   */
  async spend(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      amount: number;
      reason: CreditReason;
      requirementId?: string | null;
      note?: string | null;
      createdById?: string | null;
    },
  ): Promise<void> {
    for (let i = 0; i < input.amount; i += 1) {
      let lot: { id: string } | undefined;
      // Under READ COMMITTED a locked LIMIT 1 can come back empty when a concurrent spend just
      // drained the chosen lot while others still have credits: look again a few times.
      for (let attempt = 0; attempt < 3 && !lot; attempt += 1) {
        const rows = await tx.$queryRaw<{ id: string }[]>`
          UPDATE "CreditTransaction" SET "remaining" = "remaining" - 1, "updatedAt" = now()
          WHERE "id" = (
            SELECT "id" FROM "CreditTransaction"
            WHERE "companyId" = ${input.companyId} AND "remaining" > 0
              AND ("expiresAt" IS NULL OR "expiresAt" > now())
            ORDER BY "expiresAt" ASC NULLS LAST, "createdAt" ASC
            LIMIT 1
            FOR UPDATE
          ) AND "remaining" > 0
          RETURNING "id"`;
        lot = rows[0];
        if (!lot && (await this.balance(input.companyId, new Date(), tx)) === 0) break;
      }
      if (!lot) {
        throw new AppException(
          ERROR_CODES.INSUFFICIENT_CREDITS,
          input.reason === CreditReason.UNLOCK
            ? 'You have no lead credits left. Buy a credit pack or upgrade your plan to unlock this buy lead.'
            : 'Not enough credits.',
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
      await tx.creditTransaction.create({
        data: {
          companyId: input.companyId,
          amount: -1,
          reason: input.reason,
          lotId: lot.id,
          requirementId: input.requirementId ?? null,
          note: input.note ?? null,
          createdById: input.createdById ?? null,
        },
      });
    }
  }

  /**
   * Removes what is left in the given lots (plan credits when a term is upgraded or refunded,
   * pack credits when a pack is refunded). Spent credits stay spent.
   */
  async revokeLots(
    tx: Prisma.TransactionClient,
    where: Prisma.CreditTransactionWhereInput,
    reason: CreditReason,
    note: string,
  ): Promise<number> {
    const lots = await tx.creditTransaction.findMany({
      where: { ...where, amount: { gt: 0 }, remaining: { gt: 0 } },
      select: { id: true, companyId: true, remaining: true },
    });
    for (const lot of lots) {
      const claimed = await tx.creditTransaction.updateMany({
        where: { id: lot.id, remaining: lot.remaining },
        data: { remaining: 0 },
      });
      if (claimed.count === 1) {
        await tx.creditTransaction.create({
          data: {
            companyId: lot.companyId,
            amount: -lot.remaining,
            reason,
            lotId: lot.id,
            note,
          },
        });
      }
    }
    return lots.reduce((sum, lot) => sum + lot.remaining, 0);
  }
}
