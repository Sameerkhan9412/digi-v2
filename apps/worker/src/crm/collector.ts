import { CRM_SCORING_DEFAULTS } from '@digimart/shared';
import { PaymentStatus, Prisma, SubscriptionStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** One customer fact found in the marketplace tables. `eventKey` makes it unique forever. */
export interface CollectedEvent {
  eventKey: string;
  userId: string;
  type: string;
  entityRef: string | null;
  occurredAt: Date;
  metadata: Prisma.InputJsonObject;
}

const BATCH = 500;
const OVERLAP_MS = 10 * 60 * 1000;
const CURSOR_KEY = 'collector.cursors';

type Cursors = Record<string, string>;

/**
 * Finds customer facts in the real marketplace tables and records them as CRM events
 * (transactional-outbox equivalent, ADR-0028). Reading the tables instead of hooking each
 * workflow means a CRM bug can never break a registration, upload, enquiry or payment, and a
 * missed run is simply caught up on the next one. Verified backend data only: revenue facts come
 * from `Payment.status = PAID`, never from the browser.
 */
export class CrmCollector {
  constructor(private readonly prisma: PrismaService) {}

  /** Live run: looks at rows changed since each source's cursor (with a safety overlap). */
  async collect(now: Date): Promise<number> {
    const stored = await this.prisma.crmSetting.findUnique({ where: { key: CURSOR_KEY } });
    const cursors = (stored?.value ?? {}) as Cursors;
    const next: Cursors = { ...cursors };
    let inserted = 0;
    for (const source of SOURCES) {
      const since = cursors[source.name]
        ? new Date(new Date(cursors[source.name] as string).getTime() - OVERLAP_MS)
        : new Date(now.getTime() - 2 * 24 * 3600 * 1000);
      const found = await source.find(this.prisma, since, now);
      inserted += await this.record(found.events, false);
      // A full batch means more rows are waiting: continue from the last one seen.
      next[source.name] = (found.full && found.last ? found.last : now).toISOString();
    }
    await this.prisma.crmSetting.upsert({
      where: { key: CURSOR_KEY },
      create: { key: CURSOR_KEY, value: next },
      update: { value: next },
    });
    return inserted;
  }

  /** Replays everything that already exists, flagged historical (no scores, no alerts). */
  async collectHistorical(now: Date): Promise<number> {
    let inserted = 0;
    const epoch = new Date(0);
    for (const source of SOURCES) {
      let since = epoch;
      // Page by time until a short page comes back.
      for (let page = 0; page < 200; page += 1) {
        const found = await source.find(this.prisma, since, now);
        inserted += await this.record(found.events, true);
        if (!found.full || !found.last) break;
        since = found.last;
      }
    }
    return inserted;
  }

  private async record(events: CollectedEvent[], historical: boolean): Promise<number> {
    if (events.length === 0) return 0;
    const result = await this.prisma.crmEvent.createMany({
      data: events.map((event) => ({
        eventKey: event.eventKey,
        userId: event.userId,
        type: event.type,
        entityRef: event.entityRef,
        occurredAt: event.occurredAt,
        metadata: event.metadata,
        historical,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }
}

interface Found {
  events: CollectedEvent[];
  /** The scan stopped at the batch size: rows after `last` are still waiting. */
  full: boolean;
  last: Date | null;
}

interface Source {
  name: string;
  find(prisma: PrismaService, since: Date, now: Date): Promise<Found>;
}

const found = (events: CollectedEvent[], rows: { at: Date }[]): Found => ({
  events,
  full: rows.length >= BATCH,
  last: rows.length ? (rows[rows.length - 1] as { at: Date }).at : null,
});

const SOURCES: readonly Source[] = [
  {
    name: 'users',
    async find(prisma, since) {
      const users = await prisma.user.findMany({
        where: { createdAt: { gt: since }, role: { not: 'ADMIN' } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
        select: { id: true, createdAt: true, emailVerified: true },
      });
      const events: CollectedEvent[] = [];
      for (const user of users) {
        events.push({
          eventKey: `user.registered:${user.id}`,
          userId: user.id,
          type: 'REGISTERED',
          entityRef: `User:${user.id}`,
          occurredAt: user.createdAt,
          metadata: {},
        });
        if (user.emailVerified) {
          events.push({
            eventKey: `user.email-verified:${user.id}`,
            userId: user.id,
            type: 'EMAIL_VERIFIED',
            entityRef: `User:${user.id}`,
            occurredAt: user.emailVerified,
            metadata: {},
          });
        }
      }
      return found(
        events,
        users.map((u) => ({ at: u.createdAt })),
      );
    },
  },
  {
    name: 'companies',
    async find(prisma, since) {
      const rows = await prisma.company.findMany({
        where: { createdAt: { gt: since } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
        select: { id: true, ownerId: true, createdAt: true },
      });
      return found(
        rows.map((row) => ({
          eventKey: `company.profile-completed:${row.id}`,
          userId: row.ownerId,
          type: 'PROFILE_COMPLETED',
          entityRef: `Company:${row.id}`,
          occurredAt: row.createdAt,
          metadata: {},
        })),
        rows.map((r) => ({ at: r.createdAt })),
      );
    },
  },
  {
    name: 'products',
    async find(prisma, since) {
      const rows = await prisma.product.findMany({
        where: { createdAt: { gt: since } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
        select: { id: true, createdAt: true, company: { select: { ownerId: true } } },
      });
      return found(
        rows.map((row) => ({
          eventKey: `product.uploaded:${row.id}`,
          userId: row.company.ownerId,
          type: 'PRODUCT_UPLOADED',
          entityRef: `Product:${row.id}`,
          occurredAt: row.createdAt,
          metadata: {},
        })),
        rows.map((r) => ({ at: r.createdAt })),
      );
    },
  },
  {
    name: 'enquiries',
    async find(prisma, since) {
      const rows = await prisma.enquiry.findMany({
        where: { createdAt: { gt: since }, buyerId: { not: null } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
        select: { id: true, buyerId: true, createdAt: true },
      });
      return found(
        rows.flatMap((row) =>
          row.buyerId
            ? [
                {
                  eventKey: `enquiry.submitted:${row.id}`,
                  userId: row.buyerId,
                  type: 'ENQUIRY_SUBMITTED',
                  entityRef: `Enquiry:${row.id}`,
                  occurredAt: row.createdAt,
                  metadata: {},
                },
              ]
            : [],
        ),
        rows.map((r) => ({ at: r.createdAt })),
      );
    },
  },
  {
    name: 'requirements',
    async find(prisma, since) {
      const rows = await prisma.requirement.findMany({
        where: { createdAt: { gt: since }, buyerId: { not: null } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
        select: { id: true, buyerId: true, createdAt: true },
      });
      return found(
        rows.flatMap((row) =>
          row.buyerId
            ? [
                {
                  eventKey: `requirement.posted:${row.id}`,
                  userId: row.buyerId,
                  type: 'REQUIREMENT_POSTED',
                  entityRef: `Requirement:${row.id}`,
                  occurredAt: row.createdAt,
                  metadata: {},
                },
              ]
            : [],
        ),
        rows.map((r) => ({ at: r.createdAt })),
      );
    },
  },
  {
    name: 'payments',
    async find(prisma, since, now) {
      const select = {
        id: true,
        userId: true,
        status: true,
        kind: true,
        planId: true,
        amountPaise: true,
        createdAt: true,
        updatedAt: true,
        paidAt: true,
        failedAt: true,
      } satisfies Prisma.PaymentSelect;
      const rows = await prisma.payment.findMany({
        where: { updatedAt: { gt: since }, userId: { not: null } },
        orderBy: { updatedAt: 'asc' },
        take: BATCH,
        select,
      });
      const abandonedBefore = new Date(
        now.getTime() - CRM_SCORING_DEFAULTS.checkoutAbandonedAfterMinutes * 60 * 1000,
      );
      const events: CollectedEvent[] = [];
      for (const row of rows) {
        if (!row.userId) continue;
        const meta: Prisma.InputJsonObject = {
          kind: row.kind,
          planId: row.planId,
          amountPaise: row.amountPaise,
        };
        events.push({
          eventKey: `payment.started:${row.id}`,
          userId: row.userId,
          type: 'CHECKOUT_INITIATED',
          entityRef: `Payment:${row.id}`,
          occurredAt: row.createdAt,
          metadata: meta,
        });
        if (row.failedAt) {
          events.push({
            eventKey: `payment.failed:${row.id}`,
            userId: row.userId,
            type: 'PAYMENT_FAILED',
            entityRef: `Payment:${row.id}`,
            occurredAt: row.failedAt,
            metadata: meta,
          });
        }
        if (row.status === PaymentStatus.PAID && row.paidAt) {
          events.push({
            eventKey: `payment.paid:${row.id}`,
            userId: row.userId,
            type: 'MEMBERSHIP_PURCHASED',
            entityRef: `Payment:${row.id}`,
            occurredAt: row.paidAt,
            metadata: meta,
          });
        } else if (row.status === PaymentStatus.CREATED && row.createdAt < abandonedBefore) {
          events.push({
            eventKey: `payment.abandoned:${row.id}`,
            userId: row.userId,
            type: 'CHECKOUT_ABANDONED',
            entityRef: `Payment:${row.id}`,
            occurredAt: new Date(
              row.createdAt.getTime() +
                CRM_SCORING_DEFAULTS.checkoutAbandonedAfterMinutes * 60 * 1000,
            ),
            metadata: meta,
          });
        }
      }
      return found(
        events,
        rows.map((r) => ({ at: r.updatedAt })),
      );
    },
  },
  {
    name: 'subscriptions',
    async find(prisma, since, now) {
      const soon = new Date(
        now.getTime() + CRM_SCORING_DEFAULTS.renewalWindowDays * 24 * 3600 * 1000,
      );
      const rows = await prisma.subscription.findMany({
        where: {
          updatedAt: { gt: since },
          OR: [
            { status: SubscriptionStatus.ACTIVE, endsAt: { lte: soon } },
            { status: SubscriptionStatus.EXPIRED },
          ],
        },
        orderBy: { updatedAt: 'asc' },
        take: BATCH,
        select: {
          id: true,
          status: true,
          endsAt: true,
          updatedAt: true,
          company: { select: { ownerId: true } },
        },
      });
      return found(
        rows.map((row) => ({
          eventKey: `subscription.${row.status === SubscriptionStatus.EXPIRED ? 'expired' : 'expiring'}:${row.id}`,
          userId: row.company.ownerId,
          type:
            row.status === SubscriptionStatus.EXPIRED
              ? 'MEMBERSHIP_EXPIRED'
              : 'MEMBERSHIP_EXPIRING',
          entityRef: `Subscription:${row.id}`,
          occurredAt: row.status === SubscriptionStatus.EXPIRED ? row.endsAt : now,
          metadata: { endsAt: row.endsAt.toISOString() },
        })),
        rows.map((r) => ({ at: r.updatedAt })),
      );
    },
  },
];
