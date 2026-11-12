import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BILLING_RULES,
  JOB_NAMES,
  type LeadMatchJob,
  QUEUE_NAMES,
  type BuyerRequirement,
  type BuyLeadCard,
  type BuyLeadDetail,
  type createRequirementSchema,
  ERROR_CODES,
} from '@digimart/shared';
import { CreditReason, Prisma, ProductStatus, RequirementStatus } from '@prisma/client';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { MediaService } from '../media/media.service';
import { parseAttachments } from '../messaging/messaging.service';
import { PrismaService } from '../prisma/prisma.service';
import { CardsService, toNumber } from '../search/cards.service';
import { EntitlementsService } from '../billing/entitlements.service';
import { JobsQueue } from '../queue/jobs.queue';
import { GuestClaimService } from './guest-claim.service';

type Db = Prisma.TransactionClient | PrismaService;

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

/**
 * Queues lead matching for a buy lead that just went live (ADR-0016). The job id makes a
 * repeat enqueue a no-op, and the worker's (lead, seller) uniqueness makes a re-run harmless.
 * A failed enqueue never fails posting or approving the lead.
 */
export async function enqueueLeadMatch(jobs: JobsQueue, requirementId: string): Promise<void> {
  const job: LeadMatchJob = { requirementId };
  await jobs
    .enqueue(QUEUE_NAMES.LEADS, JOB_NAMES.LEADS_MATCH, job, { jobId: `match-${requirementId}` })
    .catch(() => undefined);
}

export interface SellerLead extends BuyLeadCard {
  unlocked: boolean;
  quoted: boolean;
}

/**
 * Requirements posted by buyers, shown to sellers as buy leads. Signed-in buyers' leads go live
 * immediately; guest leads wait as PENDING for admin approval (Phase 2) to keep spam out.
 * Contact details are released per company through an unlock, which costs one lead credit
 * (ADR-0014; repeat views are free). Formerly free and capped daily, until
 * credits arrive in Phase 3).
 */
@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly cards: CardsService,
    private readonly claims: GuestClaimService,
    private readonly entitlements: EntitlementsService,
    private readonly jobs: JobsQueue,
  ) {}

  async create(
    input: z.output<typeof createRequirementSchema>,
    user: AuthUser | undefined,
  ): Promise<BuyerRequirement> {
    let categoryId: string | null = null;
    if (input.category) {
      const category = await this.prisma.category.findFirst({
        where: { slug: input.category, isActive: true },
        select: { id: true },
      });
      if (!category) {
        throw new AppException(
          ERROR_CODES.VALIDATION_FAILED,
          'Some fields are invalid.',
          HttpStatus.BAD_REQUEST,
          [{ path: 'category', message: 'Unknown category', code: 'custom' }],
        );
      }
      categoryId = category.id;
    }
    for (const attachment of input.attachments) {
      if (!user || !this.media.isOwnedUpload(user, attachment)) {
        throw new AppException(
          ERROR_CODES.MEDIA_FORBIDDEN,
          'Sign in to attach files, and attach only your own uploads.',
          HttpStatus.FORBIDDEN,
        );
      }
    }
    const account = user
      ? await this.prisma.user.findUnique({
          where: { id: user.id },
          select: { email: true, emailVerified: true },
        })
      : null;

    const created = await this.prisma.requirement.create({
      data: {
        buyerId: user?.id ?? null,
        categoryId,
        title: input.title,
        description: input.description ?? null,
        quantity: input.quantity ?? null,
        unit: input.unit ?? null,
        budget: input.budget !== undefined ? new Prisma.Decimal(input.budget) : null,
        city: input.city ?? null,
        state: input.state ?? null,
        timeline: input.timeline ?? null,
        attachments: input.attachments.map((a) => ({
          url: a.url,
          publicId: a.publicId,
          name: a.name,
          type: a.type ?? null,
        })),
        contactName: input.contactName,
        contactEmail: account?.email ?? input.contactEmail,
        contactPhone: input.contactPhone ?? null,
        status: account?.emailVerified ? RequirementStatus.OPEN : RequirementStatus.PENDING,
      },
      select: { id: true, status: true },
    });
    if (created.status === RequirementStatus.OPEN) await enqueueLeadMatch(this.jobs, created.id);
    const [row] = await this.buyerRows({ id: created.id }, { offset: 0, limit: 1, page: 1 });
    if (!row) throw this.notFound();
    return row;
  }

  private async buyerRows(
    where: Prisma.RequirementWhereInput,
    page: PageRequest,
  ): Promise<BuyerRequirement[]> {
    const rows = await this.prisma.requirement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: page.offset,
      take: page.limit,
      select: {
        id: true,
        title: true,
        status: true,
        quantity: true,
        unit: true,
        budget: true,
        city: true,
        createdAt: true,
        category: { select: { name: true, slug: true } },
        _count: { select: { quotations: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      category: r.category,
      quantity: r.quantity,
      unit: r.unit,
      budget: toNumber(r.budget),
      city: r.city,
      quotationCount: r._count.quotations,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async buyerList(
    user: AuthUser,
    page: PageRequest,
  ): Promise<{ items: BuyerRequirement[]; total: number }> {
    await this.claims.claim(user.id);
    const where = { buyerId: user.id, status: { not: RequirementStatus.SPAM } };
    const [items, total] = await Promise.all([
      this.buyerRows(where, page),
      this.prisma.requirement.count({ where }),
    ]);
    return { items, total };
  }

  async close(user: AuthUser, id: string): Promise<BuyerRequirement> {
    const result = await this.prisma.requirement.updateMany({
      where: {
        id,
        buyerId: user.id,
        status: { in: [RequirementStatus.OPEN, RequirementStatus.PENDING] },
      },
      data: { status: RequirementStatus.CLOSED },
    });
    if (result.count === 0) throw this.notFound();
    const [row] = await this.buyerRows({ id }, { offset: 0, limit: 1, page: 1 });
    if (!row) throw this.notFound();
    return row;
  }

  /** Open requirement for quoting; throws REQUIREMENT_NOT_FOUND / REQUIREMENT_CLOSED. */
  async openForQuote(db: Db, id: string) {
    const requirement = await db.requirement.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        buyerId: true,
        title: true,
        contactName: true,
        contactEmail: true,
        contactPhone: true,
        city: true,
        quantity: true,
        unit: true,
      },
    });
    if (
      !requirement ||
      requirement.status === RequirementStatus.SPAM ||
      requirement.status === RequirementStatus.PENDING
    )
      throw this.notFound();
    if (requirement.status !== RequirementStatus.OPEN) {
      throw new AppException(
        ERROR_CODES.REQUIREMENT_CLOSED,
        'This requirement is closed.',
        HttpStatus.CONFLICT,
      );
    }
    return requirement;
  }

  async detail(id: string, viewer: AuthUser | undefined): Promise<BuyLeadDetail> {
    const row = await this.prisma.requirement.findUnique({
      where: { id },
      select: {
        id: true,
        buyerId: true,
        status: true,
        title: true,
        description: true,
        quantity: true,
        unit: true,
        budget: true,
        city: true,
        state: true,
        country: true,
        timeline: true,
        attachments: true,
        createdAt: true,
        contactName: true,
        contactEmail: true,
        contactPhone: true,
        category: { select: { name: true, slug: true } },
        _count: { select: { quotations: true } },
      },
    });
    const isOwner = Boolean(viewer && row?.buyerId === viewer.id);
    if (!row || (row.status !== RequirementStatus.OPEN && !isOwner)) throw this.notFound();

    const unlocked =
      isOwner ||
      Boolean(
        viewer?.companyId &&
        (await this.prisma.leadUnlock.findUnique({
          where: { requirementId_companyId: { requirementId: id, companyId: viewer.companyId } },
          select: { id: true },
        })),
      );
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      quantity: row.quantity,
      unit: row.unit,
      budget: toNumber(row.budget),
      city: row.city,
      state: row.state,
      country: row.country,
      timeline: row.timeline,
      category: row.category,
      attachments: unlocked ? parseAttachments(row.attachments) : [],
      createdAt: row.createdAt.toISOString(),
      unlocked,
      contact: unlocked
        ? { name: row.contactName, email: row.contactEmail, phone: row.contactPhone }
        : null,
      quotationCount: row._count.quotations,
    };
  }

  async unlock(user: AuthUser, id: string): Promise<BuyLeadDetail> {
    if (!user.companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Complete seller onboarding to unlock buy leads.',
        HttpStatus.FORBIDDEN,
      );
    }
    const companyId = user.companyId;
    const requirement = await this.openForQuote(this.prisma, id);
    if (requirement.buyerId === user.id) {
      throw new AppException(
        ERROR_CODES.FORBIDDEN,
        'This is your own requirement.',
        HttpStatus.FORBIDDEN,
      );
    }
    const existing = await this.prisma.leadUnlock.findUnique({
      where: { requirementId_companyId: { requirementId: id, companyId } },
      select: { id: true },
    });
    if (!existing) {
      const today = await this.prisma.leadUnlock.count({
        where: { companyId, createdAt: { gte: startOfToday() } },
      });
      // Anti-abuse cap; credits are the real limit (ADR-0014).
      if (today >= BILLING_RULES.MAX_UNLOCKS_PER_DAY) {
        throw new AppException(
          ERROR_CODES.UNLOCK_LIMIT_REACHED,
          `You can unlock ${BILLING_RULES.MAX_UNLOCKS_PER_DAY} buy leads per day. Try again tomorrow.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      try {
        // The unlock and its credit are one transaction: no credit, no contact details.
        await this.prisma.$transaction(async (tx) => {
          await tx.leadUnlock.create({ data: { requirementId: id, companyId } });
          await this.entitlements.spend(tx, {
            companyId,
            amount: BILLING_RULES.CREDITS_PER_UNLOCK,
            reason: CreditReason.UNLOCK,
            requirementId: id,
            createdById: user.id,
          });
        });
      } catch (error) {
        // Unlocked concurrently by the same company: already paid for, nothing to do.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))
          throw error;
      }
    }
    return this.detail(id, user);
  }

  /** Category ids a company sells in, plus their parents (a seller of "Spices" sees "Food" leads). */
  private async companyCategoryIds(companyId: string): Promise<string[]> {
    const rows = await this.prisma.product.findMany({
      where: { companyId, status: ProductStatus.ACTIVE },
      distinct: ['categoryId'],
      select: { categoryId: true, category: { select: { parentId: true } } },
    });
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.categoryId);
      if (row.category.parentId) ids.add(row.category.parentId);
    }
    return [...ids];
  }

  /** Open buy leads in the company's categories, excluding the user's own (seller overview). */
  async openLeadCount(user: AuthUser, companyId: string): Promise<number> {
    const categoryIds = await this.companyCategoryIds(companyId);
    if (categoryIds.length === 0) return 0;
    return this.prisma.requirement.count({
      where: {
        status: RequirementStatus.OPEN,
        OR: [{ buyerId: null }, { buyerId: { not: user.id } }],
        categoryId: { in: categoryIds },
      },
    });
  }

  async sellerLeads(
    user: AuthUser,
    query: { scope: 'matched' | 'all'; q?: string },
    page: PageRequest,
  ): Promise<{ items: SellerLead[]; total: number }> {
    if (!user.companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Complete seller onboarding to see buy leads.',
        HttpStatus.FORBIDDEN,
      );
    }
    const companyId = user.companyId;
    const categoryIds = query.scope === 'matched' ? await this.companyCategoryIds(companyId) : null;
    const where: Prisma.RequirementWhereInput = {
      status: RequirementStatus.OPEN,
      // Not my own requirements. Explicit null branch: NOT (buyerId = x) drops NULL rows in SQL.
      OR: [{ buyerId: null }, { buyerId: { not: user.id } }],
      ...(categoryIds ? { categoryId: { in: categoryIds } } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.requirement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: {
          id: true,
          unlocks: { where: { companyId }, select: { id: true } },
          quotations: { where: { companyId }, select: { id: true }, take: 1 },
        },
      }),
      this.prisma.requirement.count({ where }),
    ]);
    const cards = await this.cards.buyLeads(rows.map((r) => r.id));
    const flags = new Map(
      rows.map((r) => [r.id, { unlocked: r.unlocks.length > 0, quoted: r.quotations.length > 0 }]),
    );
    return {
      items: cards.map((card) => ({
        ...card,
        ...(flags.get(card.id) ?? { unlocked: false, quoted: false }),
      })),
      total,
    };
  }

  private notFound(): AppException {
    return new AppException(
      ERROR_CODES.REQUIREMENT_NOT_FOUND,
      'Requirement not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}
