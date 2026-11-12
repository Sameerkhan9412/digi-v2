import { Injectable, Logger } from '@nestjs/common';
import { istDay, LEAD_MATCH_RULES, type MatchCandidate, rankMatches } from '@digimart/shared';
import {
  CompanyStatus,
  MatchChannel,
  ProductStatus,
  RequirementStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { NotificationDispatcher } from '../notifications/dispatcher';
import { PrismaService } from '../prisma/prisma.service';
import { digestNotification, instantNotification, type MatchedLead } from './digest';

const DAY_MS = 24 * 3600 * 1000;
const IST_MS = 5.5 * 3600 * 1000;

/** Start of today in India, as an instant. */
const startOfIstDay = (now: Date) => new Date(Date.parse(`${istDay(now)}T00:00:00Z`) - IST_MS);

export interface MatchReport {
  matched: number;
  instant: number;
  digest: number;
}

/**
 * Lead matching (ADR-0016). When a buy lead goes live, sellers with live products in its
 * category are ranked (plan tier, same city, response rate) and recorded once in LeadMatch.
 * Paid sellers get an instant email (up to a daily cap); everyone else gets the daily digest.
 * All sending goes through the NotificationDispatcher, so preferences apply and WhatsApp stays
 * a no-op while WHATSAPP_ENABLED=false.
 */
@Injectable()
export class LeadMatcher {
  private readonly logger = new Logger(LeadMatcher.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  async match(requirementId: string, now = new Date()): Promise<MatchReport> {
    const report: MatchReport = { matched: 0, instant: 0, digest: 0 };
    const lead = await this.prisma.requirement.findUnique({
      where: { id: requirementId },
      select: {
        id: true,
        title: true,
        status: true,
        categoryId: true,
        buyerId: true,
        city: true,
        state: true,
        quantity: true,
        unit: true,
        budget: true,
      },
    });
    // Leads without a category cannot be matched; they stay visible on /buy-leads.
    if (!lead || lead.status !== RequirementStatus.OPEN || !lead.categoryId) return report;

    // Sellers with a live product in the lead's category or one of its subcategories.
    const companies = await this.prisma.company.findMany({
      where: {
        status: CompanyStatus.APPROVED,
        ...(lead.buyerId ? { ownerId: { not: lead.buyerId } } : {}),
        owner: { isBlocked: false },
        products: {
          some: {
            status: ProductStatus.ACTIVE,
            OR: [{ categoryId: lead.categoryId }, { category: { parentId: lead.categoryId } }],
          },
        },
      },
      select: {
        id: true,
        ownerId: true,
        city: true,
        state: true,
        planTier: true,
        responseRate: true,
      },
      take: 2000,
    });
    if (companies.length === 0) return report;

    const paidRows = await this.prisma.subscription.findMany({
      where: {
        companyId: { in: companies.map((c) => c.id) },
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
        startsAt: { lte: now },
        endsAt: { gt: now },
        plan: { pricePaise: { gt: 0 } },
      },
      select: { companyId: true },
    });
    const paid = new Set(paidRows.map((row) => row.companyId));
    const candidates: MatchCandidate[] = companies.map((c) => ({
      companyId: c.id,
      planTier: c.planTier,
      paid: paid.has(c.id),
      city: c.city,
      state: c.state,
      responseRate: c.responseRate,
    }));
    const ranked = rankMatches(candidates, lead);

    // Instant emails already sent today per paid seller (the daily cap).
    const sentToday = await this.prisma.leadMatch.groupBy({
      by: ['companyId'],
      where: {
        companyId: { in: ranked.filter((r) => r.paid).map((r) => r.companyId) },
        channel: MatchChannel.INSTANT,
        createdAt: { gte: startOfIstDay(now) },
      },
      _count: { _all: true },
    });
    const todayCount = new Map(sentToday.map((row) => [row.companyId, row._count._all]));

    const rows = ranked.map((r) => ({
      requirementId: lead.id,
      companyId: r.companyId,
      rank: r.rank,
      cityMatch: r.cityMatch,
      channel:
        r.paid && (todayCount.get(r.companyId) ?? 0) < LEAD_MATCH_RULES.INSTANT_PER_SELLER_PER_DAY
          ? MatchChannel.INSTANT
          : MatchChannel.DIGEST,
    }));
    // A re-run (retry, reopened lead) skips sellers already matched.
    const created = await this.prisma.leadMatch.createMany({ data: rows, skipDuplicates: true });
    report.matched = created.count;

    const instant = await this.prisma.leadMatch.findMany({
      where: { requirementId: lead.id, channel: MatchChannel.INSTANT, notifiedAt: null },
      orderBy: { rank: 'asc' },
      select: { id: true, company: { select: { ownerId: true } } },
    });
    const matchedLead: MatchedLead = { ...lead, budget: lead.budget?.toNumber() ?? null };
    for (const match of instant) {
      // Claim first: a concurrent run never emails the same seller twice.
      const claimed = await this.prisma.leadMatch.updateMany({
        where: { id: match.id, notifiedAt: null },
        data: { notifiedAt: new Date() },
      });
      if (claimed.count !== 1) continue;
      try {
        await this.dispatcher.dispatch(instantNotification(match.company.ownerId, matchedLead));
        report.instant += 1;
      } catch (error) {
        this.logger.warn(
          { matchId: match.id, err: (error as Error).message },
          'Instant lead alert failed; moved to the digest',
        );
        await this.prisma.leadMatch.update({
          where: { id: match.id },
          data: { notifiedAt: null, channel: MatchChannel.DIGEST },
        });
      }
    }
    report.digest = rows.filter((r) => r.channel === MatchChannel.DIGEST).length;
    this.logger.log({ requirementId, ...report }, 'Buy lead matched');
    return report;
  }

  /** Sends each seller one email with their pending digest matches. */
  async sendDigests(now = new Date()): Promise<{ companies: number; leads: number; sent: number }> {
    const oldest = new Date(now.getTime() - LEAD_MATCH_RULES.DIGEST_MAX_AGE_DAYS * DAY_MS);
    const pending = await this.prisma.leadMatch.findMany({
      where: { channel: MatchChannel.DIGEST, notifiedAt: null },
      orderBy: [{ companyId: 'asc' }, { createdAt: 'desc' }],
      take: 20_000,
      select: {
        id: true,
        companyId: true,
        createdAt: true,
        company: { select: { ownerId: true, name: true, status: true } },
        requirement: {
          select: {
            id: true,
            title: true,
            status: true,
            city: true,
            quantity: true,
            unit: true,
            budget: true,
          },
        },
      },
    });

    const groups = new Map<string, { ownerId: string; name: string; leads: MatchedLead[] }>();
    for (const match of pending) {
      const fresh =
        match.createdAt >= oldest &&
        match.requirement.status === RequirementStatus.OPEN &&
        match.company.status === CompanyStatus.APPROVED;
      if (!fresh) continue;
      const group = groups.get(match.companyId) ?? {
        ownerId: match.company.ownerId,
        name: match.company.name,
        leads: [],
      };
      group.leads.push({
        ...match.requirement,
        budget: match.requirement.budget?.toNumber() ?? null,
      });
      groups.set(match.companyId, group);
    }

    // Everything picked up is settled: sent now, or too old / closed to be worth sending.
    await this.prisma.leadMatch.updateMany({
      where: { id: { in: pending.map((m) => m.id) } },
      data: { notifiedAt: now },
    });

    let sent = 0;
    for (const group of groups.values()) {
      try {
        await this.dispatcher.dispatch(digestNotification(group, group.leads));
        sent += 1;
      } catch (error) {
        this.logger.warn(
          { userId: group.ownerId, err: (error as Error).message },
          'Digest delivery failed for one seller',
        );
      }
    }
    const leads = new Set(pending.map((m) => m.requirement.id)).size;
    this.logger.log({ companies: groups.size, leads, sent }, 'Buy-lead digest sent');
    return { companies: groups.size, leads, sent };
  }

  /**
   * Response rate (ADR-0016): the share of a company's buyer enquiries from the last 90 days
   * (older than 24 h, so each has had its full chance) that the owner answered within 24 h.
   * Companies without such enquiries keep null ("not enough data").
   */
  async updateResponseRates(): Promise<number> {
    return this.prisma.$executeRaw`
      WITH answered AS (
        SELECT e."companyId",
          EXISTS (
            SELECT 1 FROM "Message" m
            WHERE m."enquiryId" = e.id AND m."senderId" = c."ownerId"
              AND m."createdAt" <= e."createdAt" + make_interval(hours => ${LEAD_MATCH_RULES.RESPONSE_WINDOW_HOURS})
          ) AS ok
        FROM "Enquiry" e JOIN "Company" c ON c.id = e."companyId"
        WHERE e.source IN ('MARKETPLACE', 'WEBSITE')
          AND e."createdAt" >= now() - make_interval(days => ${LEAD_MATCH_RULES.RESPONSE_PERIOD_DAYS})
          AND e."createdAt" < now() - make_interval(hours => ${LEAD_MATCH_RULES.RESPONSE_WINDOW_HOURS})
      ), rates AS (
        SELECT "companyId", round(100.0 * count(*) FILTER (WHERE ok) / count(*))::int AS rate
        FROM answered GROUP BY "companyId"
      )
      UPDATE "Company" c SET "responseRate" = rates.rate, "updatedAt" = now()
      FROM rates WHERE c.id = rates."companyId" AND c."responseRate" IS DISTINCT FROM rates.rate`;
  }
}
