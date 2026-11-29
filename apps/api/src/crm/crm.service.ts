import { Injectable } from '@nestjs/common';
import {
  CRM_ACTIVITY_LABELS,
  CRM_TAG_LABELS,
  type CrmActivityType,
  type CrmDashboard,
  type CrmLeadQuery,
  type CrmLeadRow,
  type CrmMe,
  type CrmTag,
  callPriority,
} from '@digimart/shared';
import {
  CrmFollowUpStatus,
  CrmLeadStatus,
  CrmTemperature,
  PaymentKind,
  PaymentStatus,
  Prisma,
  SubscriptionStatus,
} from '@prisma/client';
import { type PageRequest } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { type CrmAccess } from './crm.guard';

const CLOSED: CrmLeadStatus[] = [
  CrmLeadStatus.CONVERTED,
  CrmLeadStatus.LOST,
  CrmLeadStatus.DO_NOT_CONTACT,
];
const DAY_MS = 24 * 3600 * 1000;
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
/** Call First sorts everything it may call in memory; this bounds the work. */
const QUEUE_LIMIT = 3000;

const istDay = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);

/** Midnight today in India, as a UTC instant. */
function startOfIstDay(now: Date): Date {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - IST_OFFSET_MS);
}

const rowSelect = {
  id: true,
  userId: true,
  companyId: true,
  name: true,
  companyName: true,
  phone: true,
  email: true,
  customerType: true,
  businessType: true,
  city: true,
  registeredAt: true,
  score: true,
  temperature: true,
  status: true,
  lastActivityAt: true,
  lastActivityType: true,
  lastCallAt: true,
  nextFollowUpAt: true,
  doNotContact: true,
  assignedTo: { select: { id: true, name: true } },
  tags: { select: { tag: true, reason: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.CrmLeadSelect;

type RowRecord = Prisma.CrmLeadGetPayload<{ select: typeof rowSelect }>;

@Injectable()
export class CrmService {
  constructor(private readonly prisma: PrismaService) {}

  me(access: CrmAccess): CrmMe {
    return { role: access.role, scope: access.scope };
  }

  /* ───────────── lead table ───────────── */

  async leads(
    access: CrmAccess,
    query: CrmLeadQuery,
    page: PageRequest,
    now = new Date(),
  ): Promise<{ items: CrmLeadRow[]; total: number }> {
    const where = this.where(access, query, now);
    if (query.view === 'call_first') return this.callFirst(where, page, now);

    const order: Prisma.CrmLeadOrderByWithRelationInput[] =
      query.sort === 'score'
        ? [{ score: 'desc' }, { registeredAt: 'desc' }]
        : query.sort === 'activity'
          ? [{ lastActivityAt: { sort: 'desc', nulls: 'last' } }, { registeredAt: 'desc' }]
          : [{ registeredAt: 'desc' }, { id: 'desc' }];
    const [rows, total] = await Promise.all([
      this.prisma.crmLead.findMany({
        where,
        orderBy: order,
        skip: page.offset,
        take: page.limit,
        select: rowSelect,
      }),
      this.prisma.crmLead.count({ where }),
    ]);
    return { items: await this.toRows(rows, null), total };
  }

  private where(access: CrmAccess, query: CrmLeadQuery, now: Date): Prisma.CrmLeadWhereInput {
    const and: Prisma.CrmLeadWhereInput[] = [];
    // Employee-level data permission: a telecaller can only ever read their own leads.
    if (access.scope === 'OWN') and.push({ assignedToId: access.userId });

    const tag = (name: string): Prisma.CrmLeadWhereInput => ({ tags: { some: { tag: name } } });
    switch (query.view) {
      case 'new_registrations':
        and.push(tag('NEW_REGISTRATION'));
        break;
      case 'super_hot':
        and.push({ temperature: CrmTemperature.SUPER_HOT });
        break;
      case 'hot':
        and.push({ temperature: CrmTemperature.HOT });
        break;
      case 'warm':
        and.push({ temperature: CrmTemperature.WARM });
        break;
      case 'cold':
        and.push({ temperature: CrmTemperature.COLD });
        break;
      case 'unscored':
        and.push({ temperature: CrmTemperature.UNSCORED });
        break;
      case 'mine':
        and.push({ assignedToId: access.userId });
        break;
      case 'unassigned':
        and.push({ assignedToId: null, status: { notIn: CLOSED } });
        break;
      case 'converted':
        and.push({ status: CrmLeadStatus.CONVERTED });
        break;
      case 'membership_interested':
        and.push(tag('MEMBERSHIP_INTERESTED'));
        break;
      case 'checkout_abandoned':
        and.push(tag('CHECKOUT_ABANDONED'));
        break;
      case 'payment_failed':
        and.push(tag('PAYMENT_FAILED'));
        break;
      case 'overdue_followups':
        and.push({ followUps: { some: { status: CrmFollowUpStatus.OPEN, dueAt: { lt: now } } } });
        break;
      case 'call_first':
        and.push({ status: { notIn: CLOSED }, doNotContact: false });
        break;
      case 'all':
        break;
    }
    if (query.temperature) and.push({ temperature: query.temperature });
    if (query.status) and.push({ status: query.status });
    if (query.customerType) and.push({ customerType: query.customerType });
    if (query.assignedToId && access.scope === 'ALL')
      and.push({ assignedToId: query.assignedToId });
    if (query.tag) and.push(tag(query.tag));
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      and.push({
        OR: [
          { name: contains },
          { companyName: contains },
          { email: contains },
          { phone: contains },
        ],
      });
    }
    return { AND: and };
  }

  /** Orders every callable lead by the Call First rules and returns the requested page. */
  private async callFirst(
    where: Prisma.CrmLeadWhereInput,
    page: PageRequest,
    now: Date,
  ): Promise<{ items: CrmLeadRow[]; total: number }> {
    const candidates = await this.prisma.crmLead.findMany({
      where,
      take: QUEUE_LIMIT,
      select: {
        id: true,
        score: true,
        registeredAt: true,
        temperature: true,
        status: true,
        doNotContact: true,
        firstContactAt: true,
        tags: { select: { tag: true } },
        followUps: {
          where: { status: CrmFollowUpStatus.OPEN },
          select: { kind: true, dueAt: true },
        },
      },
    });
    const ranked = candidates
      .map((lead) => ({
        lead,
        entry: callPriority(
          {
            temperature: lead.temperature,
            status: lead.status,
            doNotContact: lead.doNotContact,
            firstContactAt: lead.firstContactAt,
            tags: lead.tags.map((t) => t.tag),
            followUps: lead.followUps,
          },
          now,
        ),
      }))
      .flatMap((item) => (item.entry ? [{ lead: item.lead, entry: item.entry }] : []))
      .sort(
        (a, b) =>
          a.entry.rank - b.entry.rank ||
          b.lead.score - a.lead.score ||
          a.lead.registeredAt.getTime() - b.lead.registeredAt.getTime(),
      );
    const slice = ranked.slice(page.offset, page.offset + page.limit);
    const rows = await this.prisma.crmLead.findMany({
      where: { id: { in: slice.map((s) => s.lead.id) } },
      select: rowSelect,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const ordered = slice.flatMap((s, index) => {
      const row = byId.get(s.lead.id);
      return row ? [{ row, priority: page.offset + index + 1, reason: s.entry.reason }] : [];
    });
    const items = await this.toRows(
      ordered.map((o) => o.row),
      new Map(ordered.map((o) => [o.row.id, { priority: o.priority, reason: o.reason }])),
    );
    return { items, total: ranked.length };
  }

  /** Table-shaped rows for these lead ids (used by the customer profile). */
  async rowsByIds(ids: string[]): Promise<CrmLeadRow[]> {
    const rows = await this.prisma.crmLead.findMany({
      where: { id: { in: ids } },
      select: rowSelect,
    });
    return this.toRows(rows, null);
  }

  private async toRows(
    rows: RowRecord[],
    queue: Map<string, { priority: number; reason: string }> | null,
  ): Promise<CrmLeadRow[]> {
    const companyIds = rows.flatMap((row) => (row.companyId ? [row.companyId] : []));
    const now = new Date();
    const subscriptions = companyIds.length
      ? await this.prisma.subscription.findMany({
          where: {
            companyId: { in: companyIds },
            status: SubscriptionStatus.ACTIVE,
            endsAt: { gt: now },
          },
          orderBy: { endsAt: 'desc' },
          select: { companyId: true, plan: { select: { name: true } } },
        })
      : [];
    const plan = new Map<string, string>();
    for (const sub of subscriptions)
      if (!plan.has(sub.companyId)) plan.set(sub.companyId, sub.plan.name);

    return rows.map((row) => {
      const tags = row.tags.map((t) => ({
        tag: t.tag,
        label: CRM_TAG_LABELS[t.tag as CrmTag] ?? t.tag,
        reason: t.reason,
      }));
      const queued = queue?.get(row.id) ?? null;
      const hotTag = tags.find((t) => t.tag !== 'INACTIVE_CUSTOMER');
      return {
        id: row.id,
        customerId: row.userId,
        name: row.name,
        companyName: row.companyName,
        phone: row.phone,
        email: row.email,
        customerType: row.customerType,
        businessType: row.businessType,
        city: row.city,
        registeredAt: row.registeredAt.toISOString(),
        membership: row.companyId ? (plan.get(row.companyId) ?? null) : null,
        score: row.score,
        temperature: row.temperature,
        status: row.status,
        tags,
        reason: queued?.reason ?? hotTag?.reason ?? null,
        latestActivity: row.lastActivityType
          ? {
              type: row.lastActivityType,
              label:
                CRM_ACTIVITY_LABELS[row.lastActivityType as CrmActivityType] ??
                row.lastActivityType,
            }
          : null,
        lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
        assignedTo: row.assignedTo,
        lastCallAt: row.lastCallAt?.toISOString() ?? null,
        nextFollowUpAt: row.nextFollowUpAt?.toISOString() ?? null,
        doNotContact: row.doNotContact,
        priority: queued?.priority ?? null,
      };
    });
  }

  /* ───────────── dashboard ───────────── */

  async dashboard(access: CrmAccess, now = new Date()): Promise<CrmDashboard> {
    const own: Prisma.CrmLeadWhereInput =
      access.scope === 'OWN' ? { assignedToId: access.userId } : {};
    const today = startOfIstDay(now);
    const since = new Date(today.getTime() - 29 * DAY_MS);
    const tagCount = (tag: string) =>
      this.prisma.crmLead.count({ where: { ...own, tags: { some: { tag } } } });
    const temp = (temperature: CrmTemperature) =>
      this.prisma.crmLead.count({ where: { ...own, temperature } });
    const followUp = (where: Prisma.CrmFollowUpWhereInput) =>
      this.prisma.crmFollowUp.count({
        where: { status: CrmFollowUpStatus.OPEN, lead: own, ...where },
      });
    const leadScope =
      access.scope === 'OWN' ? Prisma.sql`AND "assignedToId" = ${access.userId}` : Prisma.empty;
    const paymentScope =
      access.scope === 'OWN'
        ? Prisma.sql`AND "userId" IN (SELECT "userId" FROM "CrmLead" WHERE "assignedToId" = ${access.userId})`
        : Prisma.empty;
    const activityScope =
      access.scope === 'OWN'
        ? Prisma.sql`AND "leadId" IN (SELECT id FROM "CrmLead" WHERE "assignedToId" = ${access.userId})`
        : Prisma.empty;

    const [
      customers,
      leads,
      newToday,
      unassigned,
      converted,
      superHot,
      hot,
      warm,
      cold,
      unscored,
      pending,
      callbacksToday,
      overdue,
      membershipInterested,
      checkoutAbandoned,
      paymentFailed,
      sales,
      registrations,
      activity,
      conversions,
      salesByDay,
      staff,
      callFirst,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: { not: 'ADMIN' }, crmStaff: null } }),
      this.prisma.crmLead.count({ where: own }),
      this.prisma.crmLead.count({ where: { ...own, registeredAt: { gte: today } } }),
      this.prisma.crmLead.count({
        where: { ...own, assignedToId: null, status: { notIn: CLOSED } },
      }),
      this.prisma.crmLead.count({ where: { ...own, status: CrmLeadStatus.CONVERTED } }),
      temp(CrmTemperature.SUPER_HOT),
      temp(CrmTemperature.HOT),
      temp(CrmTemperature.WARM),
      temp(CrmTemperature.COLD),
      temp(CrmTemperature.UNSCORED),
      followUp({ dueAt: { lte: now } }),
      followUp({
        kind: 'CALLBACK',
        dueAt: { gte: today, lt: new Date(today.getTime() + DAY_MS) },
      }),
      followUp({ dueAt: { lt: now } }),
      tagCount('MEMBERSHIP_INTERESTED'),
      tagCount('CHECKOUT_ABANDONED'),
      tagCount('PAYMENT_FAILED'),
      // Verified sales only: Razorpay-confirmed payments, never the browser's word.
      this.prisma.payment.aggregate({
        where: {
          status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] },
          kind: PaymentKind.PLAN,
          ...(access.scope === 'OWN' ? { user: { crmLead: { assignedToId: access.userId } } } : {}),
        },
        _count: true,
        _sum: { amountPaise: true },
      }),
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char("registeredAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM "CrmLead" WHERE "registeredAt" >= ${since} ${leadScope} GROUP BY 1`,
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char("occurredAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM "CrmActivity" WHERE "occurredAt" >= ${since} ${activityScope} GROUP BY 1`,
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char("convertedAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM "CrmLead" WHERE "convertedAt" >= ${since} ${leadScope} GROUP BY 1`,
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char("paidAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, coalesce(sum("amountPaise"), 0)::int AS n
        FROM "Payment" WHERE "paidAt" >= ${since} AND kind = 'PLAN' AND status IN ('PAID', 'PARTIALLY_REFUNDED') ${paymentScope} GROUP BY 1`,
      this.prisma.crmStaff.findMany({
        where: {
          isActive: true,
          ...(access.scope === 'OWN' ? { userId: access.userId } : { role: { not: 'VIEWER' } }),
        },
        select: { userId: true, role: true, user: { select: { name: true, email: true } } },
      }),
      this.callFirstCount(own, now),
    ]);

    const days = Array.from({ length: 30 }, (_, i) =>
      istDay(new Date(since.getTime() + i * DAY_MS)),
    );
    const series = (rows: { day: string; n: number }[]) => {
      const map = new Map(rows.map((r) => [r.day, Number(r.n)]));
      return days.map((day) => ({ day, count: map.get(day) ?? 0 }));
    };

    const executives = await Promise.all(
      staff.map(async (member) => {
        const mine: Prisma.CrmLeadWhereInput = { assignedToId: member.userId };
        const [assigned, open, won, late] = await Promise.all([
          this.prisma.crmLead.count({ where: mine }),
          this.prisma.crmLead.count({ where: { ...mine, status: { notIn: CLOSED } } }),
          this.prisma.crmLead.count({ where: { ...mine, status: CrmLeadStatus.CONVERTED } }),
          this.prisma.crmFollowUp.count({
            where: { status: CrmFollowUpStatus.OPEN, dueAt: { lt: now }, lead: mine },
          }),
        ]);
        return {
          id: member.userId,
          name: member.user.name ?? member.user.email,
          role: member.role,
          assigned,
          open,
          converted: won,
          overdue: late,
        };
      }),
    );

    const me = access.role === 'ADMIN' ? null : await this.myDay(access.userId, today);

    return {
      scope: access.scope,
      totals: {
        customers,
        leads,
        newToday,
        unassigned,
        converted,
        conversionRate: leads === 0 ? 0 : Math.round((converted / leads) * 1000) / 10,
      },
      temperatures: { superHot, hot, warm, cold, unscored },
      followUps: { pending, callbacksToday, overdue },
      intent: { membershipInterested, checkoutAbandoned, paymentFailed, callFirst },
      sales: { count: sales._count, amountPaise: sales._sum.amountPaise ?? 0 },
      charts: {
        registrations: series(registrations),
        activity: series(activity),
        conversions: series(conversions),
        salesPaise: series(salesByDay),
      },
      me,
      executives,
    };
  }

  /** One team member's own day: calls against target, and leads still waiting for a first call. */
  private async myDay(userId: string, today: Date) {
    const mine: Prisma.CrmLeadWhereInput = { assignedToId: userId };
    const [staff, callsToday, callsThisWeek, toContact, assignedToday] = await Promise.all([
      this.prisma.crmStaff.findUnique({ where: { userId }, select: { dailyCallTarget: true } }),
      this.prisma.crmCallLog.count({ where: { callerId: userId, calledAt: { gte: today } } }),
      this.prisma.crmCallLog.count({
        where: { callerId: userId, calledAt: { gte: new Date(today.getTime() - 6 * DAY_MS) } },
      }),
      this.prisma.crmLead.count({
        where: { ...mine, status: { notIn: CLOSED }, doNotContact: false, firstContactAt: null },
      }),
      this.prisma.crmLead.count({ where: { ...mine, assignedAt: { gte: today } } }),
    ]);
    return {
      callsToday,
      callsThisWeek,
      dailyCallTarget: staff?.dailyCallTarget ?? 0,
      toContact,
      assignedToday,
    };
  }

  /** Size of the Call First queue (every callable lead). */
  private callFirstCount(own: Prisma.CrmLeadWhereInput, _now: Date): Promise<number> {
    return this.prisma.crmLead.count({
      where: { ...own, status: { notIn: CLOSED }, doNotContact: false },
    });
  }
}
