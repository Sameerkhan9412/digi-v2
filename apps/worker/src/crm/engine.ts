import {
  type AssignmentCandidate,
  type AssignmentMode,
  pickAssignee,
  CRM_ACTIVITY_LABELS,
  type CrmActivityType,
  CRM_SCORING_DEFAULTS,
  type CrmScoringConfig,
  awardPoints,
  classifyTemperature,
  deriveTags,
  dueInactivity,
  mergeRules,
  scoreFromEntries,
  type CrmTemperatureName,
} from '@digimart/shared';
import {
  CrmEventStatus,
  CrmFollowUpKind,
  CrmFollowUpStatus,
  CrmLeadSource,
  CrmLeadStatus,
  CrmStaffRole,
  NotificationType,
  Prisma,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 24 * 3600 * 1000;
const TERMINAL: CrmLeadStatus[] = [
  CrmLeadStatus.CONVERTED,
  CrmLeadStatus.LOST,
  CrmLeadStatus.DO_NOT_CONTACT,
];
const RANK: Record<CrmTemperatureName, number> = {
  UNSCORED: 0,
  COLD: 1,
  WARM: 2,
  HOT: 3,
  SUPER_HOT: 4,
};

/** Alerts the team gets, by activity (the brief's notification list). */
const ALERTS: Record<string, string> = {
  MEMBERSHIP_VIEWED: 'is looking at membership plans',
  PLAN_SELECTED: 'selected a membership plan',
  CHECKOUT_ABANDONED: 'abandoned checkout',
  PAYMENT_FAILED: 'had a failed payment',
  MEMBERSHIP_PURCHASED: 'bought a membership',
  CALLBACK_REQUESTED: 'asked for a call back',
  MEMBERSHIP_EXPIRING: 'has a membership expiring soon',
};

/**
 * Within a batch, each customer's registration event goes before their other events, so the lead
 * is always created as a registration (timestamps can differ by a few milliseconds). Customers
 * stay in the order they first appear.
 */
export function registrationsFirst<T extends { userId: string; type: string }>(events: T[]): T[] {
  const byUser = new Map<string, T[]>();
  for (const event of events) {
    const list = byUser.get(event.userId) ?? [];
    list.push(event);
    byUser.set(event.userId, list);
  }
  return [...byUser.values()].flatMap((list) => [
    ...list.filter((e) => e.type === 'REGISTERED'),
    ...list.filter((e) => e.type !== 'REGISTERED'),
  ]);
}

export interface BatchResult {
  processed: number;
  skipped: number;
  failed: number;
}

/**
 * Turns pending CRM events into leads, activities, scores, tags and alerts (ADR-0028).
 * Events are processed one at a time in time order inside one transaction each, and every event
 * is linked to its activity by a unique id, so a retry or a duplicate can never score twice.
 */
export class CrmEngine {
  constructor(private readonly prisma: PrismaService) {}

  async config(): Promise<{ config: CrmScoringConfig; mode: AssignmentMode }> {
    const row = await this.prisma.crmSetting.findUnique({ where: { key: 'config' } });
    const stored = (row?.value ?? {}) as Partial<CrmScoringConfig> & {
      assignmentMode?: AssignmentMode;
    };
    return {
      config: {
        ...CRM_SCORING_DEFAULTS,
        ...stored,
        thresholds: { ...CRM_SCORING_DEFAULTS.thresholds, ...(stored.thresholds ?? {}) },
      },
      mode: stored.assignmentMode === 'ROUND_ROBIN' ? 'ROUND_ROBIN' : 'WORKLOAD',
    };
  }

  /** Processes up to `limit` pending events, oldest first. */
  async processPending(limit = 200): Promise<BatchResult> {
    const events = registrationsFirst(
      await this.prisma.crmEvent.findMany({
        where: { status: CrmEventStatus.PENDING },
        orderBy: { occurredAt: 'asc' },
        take: limit,
      }),
    );
    const result: BatchResult = { processed: 0, skipped: 0, failed: 0 };
    for (const event of events) {
      try {
        const outcome = await this.processEvent(event.id);
        if (outcome === 'skipped') result.skipped += 1;
        else result.processed += 1;
      } catch (error) {
        result.failed += 1;
        await this.prisma.crmEvent.update({
          where: { id: event.id },
          data: {
            attempts: { increment: 1 },
            lastError: (error as Error).message.slice(0, 500),
            // Three tries, then it waits in the failed list for an admin.
            status: event.attempts + 1 >= 3 ? CrmEventStatus.FAILED : CrmEventStatus.PENDING,
          },
        });
      }
    }
    return result;
  }

  async processEvent(eventId: string): Promise<'processed' | 'skipped' | 'already'> {
    const now = new Date();
    const { config, mode } = await this.config();
    const overrides = await this.prisma.crmScoringRule.findMany();
    const rules = mergeRules(overrides as never);
    const alerts: AlertJob[] = [];

    const outcome = await this.prisma.$transaction(
      async (tx) => {
        const event = await tx.crmEvent.findUnique({ where: { id: eventId } });
        if (!event || event.status !== CrmEventStatus.PENDING) return 'already' as const;

        const user = await tx.user.findUnique({
          where: { id: event.userId },
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            isBlocked: true,
            createdAt: true,
            crmStaff: { select: { id: true } },
            company: {
              select: {
                id: true,
                name: true,
                businessType: true,
                city: true,
                state: true,
              },
            },
          },
        });
        if (!user || user.role === Role.ADMIN || user.crmStaff) {
          await tx.crmEvent.update({
            where: { id: event.id },
            data: { status: CrmEventStatus.SKIPPED, processedAt: now },
          });
          return 'skipped' as const;
        }

        let lead = await tx.crmLead.findUnique({ where: { userId: user.id } });
        // A brand-new customer is a registration whichever of their events reaches us first
        // (their email-verified or sign-in event can arrive before the registration event).
        const isRegistration = lead
          ? event.type === 'REGISTERED' && !event.historical
          : await this.isNewRegistration(tx, user, event, now);
        let created = false;
        if (!lead) {
          const assignee = isRegistration ? await this.nextAssignee(tx, mode) : null;
          lead = await tx.crmLead.create({
            data: {
              userId: user.id,
              companyId: user.company?.id ?? null,
              source: isRegistration ? CrmLeadSource.REGISTRATION : CrmLeadSource.HISTORICAL_SYNC,
              name: user.name,
              companyName: user.company?.name ?? null,
              phone: user.phone,
              email: user.email,
              businessType: user.company?.businessType ?? null,
              city: user.company?.city ?? null,
              state: user.company?.state ?? null,
              customerType: user.company ? 'SELLER' : 'BUYER',
              registeredAt: user.createdAt,
              assignedToId: assignee,
              assignedAt: assignee ? now : null,
              firstContactDueAt: isRegistration
                ? new Date(user.createdAt.getTime() + config.firstContactSlaHours * 3600 * 1000)
                : null,
            },
          });
          created = true;
          if (isRegistration) {
            await tx.crmFollowUp.create({
              data: {
                leadId: lead.id,
                kind: CrmFollowUpKind.FIRST_CONTACT,
                dueAt: lead.firstContactDueAt ?? now,
                assigneeId: assignee,
                note: 'First contact: introduce Digimart 360 and understand what the customer needs.',
              },
            });
            await tx.crmLead.update({
              where: { id: lead.id },
              data: { nextFollowUpAt: lead.firstContactDueAt },
            });
          }
        } else if (user.company && (!lead.companyId || lead.companyName !== user.company.name)) {
          lead = await tx.crmLead.update({
            where: { id: lead.id },
            data: {
              companyId: user.company.id,
              companyName: user.company.name,
              businessType: user.company.businessType,
              city: user.company.city,
              state: user.company.state,
              customerType: 'SELLER',
            },
          });
        }

        // Record the activity once per event (unique eventId).
        const sinceWindow = new Date(event.occurredAt.getTime() - config.windowDays * DAY_MS);
        const priorEntries = await tx.crmScoreEntry.findMany({
          where: { leadId: lead.id, occurredAt: { gt: sinceWindow } },
          select: { type: true, points: true, occurredAt: true },
        });
        const award = event.historical
          ? { points: 0, reason: `${labelOf(event.type)} (existing record, not scored)` }
          : awardPoints(event.type, priorEntries, rules, event.occurredAt, config.windowDays);

        await tx.crmActivity.create({
          data: {
            leadId: lead.id,
            userId: user.id,
            type: event.type,
            entityRef: event.entityRef,
            points: award.points,
            occurredAt: event.occurredAt,
            metadata: event.metadata ?? {},
            eventId: event.id,
          },
        });
        if (!event.historical) {
          await tx.crmScoreEntry.create({
            data: {
              leadId: lead.id,
              type: event.type,
              points: award.points,
              reason: award.reason,
              occurredAt: event.occurredAt,
            },
          });
        }

        const before = lead.temperature;
        const state = await this.refresh(tx, lead.id, user.company?.id ?? null, now, config);
        const touched = state.lastActivityAt;

        // Purchases move the lead out of the sales queue.
        const data: Prisma.CrmLeadUpdateInput = {};
        if (
          event.type === 'MEMBERSHIP_PURCHASED' &&
          !event.historical &&
          !TERMINAL.includes(lead.status)
        ) {
          data.status = CrmLeadStatus.CONVERTED;
          data.convertedAt = event.occurredAt;
        }
        if (event.type === 'CALLBACK_REQUESTED' && !event.historical) {
          await tx.crmFollowUp.create({
            data: {
              leadId: lead.id,
              kind: CrmFollowUpKind.CALLBACK,
              dueAt: event.occurredAt,
              assigneeId: lead.assignedToId,
              note: 'The customer asked for a call back.',
            },
          });
        }
        if (Object.keys(data).length > 0) await tx.crmLead.update({ where: { id: lead.id }, data });

        await tx.crmEvent.update({
          where: { id: event.id },
          data: { status: CrmEventStatus.PROCESSED, processedAt: now, lastError: null },
        });

        if (!event.historical) {
          const who = user.name ?? user.company?.name ?? user.email;
          const link = `/admin/telecrm/leads/${lead.id}`;
          const recipients = await this.recipients(tx, lead.assignedToId);
          if (created && isRegistration) {
            alerts.push({
              userIds: recipients,
              title: 'New registration',
              body: `${who} just registered${lead.assignedToId ? ' and was assigned to you' : ''}. Call first.`,
              link,
            });
          }
          if (ALERTS[event.type]) {
            alerts.push({
              userIds: recipients,
              title: 'Customer activity',
              body: `${who} ${ALERTS[event.type]}.`,
              link,
            });
          }
          const after = state.temperature;
          if (
            RANK[after] >= RANK.HOT &&
            RANK[after] > RANK[before] &&
            !(created && isRegistration)
          ) {
            alerts.push({
              userIds: recipients,
              title: after === 'SUPER_HOT' ? 'Super Hot Lead' : 'New Hot Lead',
              body: `${who} is now ${after === 'SUPER_HOT' ? 'a Super Hot' : 'a Hot'} Lead (score ${state.score}).`,
              link,
            });
          }
          if (lead.assignedToId && created) {
            alerts.push({
              userIds: [lead.assignedToId],
              title: 'New lead assigned',
              body: `${who} was assigned to you.`,
              link,
            });
          }
        }
        void touched;
        return 'processed' as const;
      },
      { timeout: 20000 },
    );

    // Alerts go out after the data is saved, and never fail the event.
    if (outcome === 'processed') await this.notify(alerts).catch(() => undefined);
    return outcome;
  }

  /** Recomputes score, temperature, last activity and tags from the saved facts. */
  private async refresh(
    tx: Prisma.TransactionClient,
    leadId: string,
    companyId: string | null,
    now: Date,
    config: CrmScoringConfig,
  ) {
    const since = new Date(now.getTime() - config.windowDays * DAY_MS);
    const [entries, activities, subscription, openCallback, anyScore, lead] = await Promise.all([
      tx.crmScoreEntry.findMany({
        where: { leadId },
        select: { type: true, points: true, occurredAt: true },
      }),
      tx.crmActivity.findMany({
        where: { leadId, occurredAt: { gt: since } },
        select: { type: true, occurredAt: true },
      }),
      companyId
        ? tx.subscription.findFirst({
            where: { companyId, status: SubscriptionStatus.ACTIVE, endsAt: { gt: now } },
            orderBy: { endsAt: 'desc' },
            select: { endsAt: true },
          })
        : Promise.resolve(null),
      tx.crmFollowUp.count({
        where: { leadId, kind: CrmFollowUpKind.CALLBACK, status: CrmFollowUpStatus.OPEN },
      }),
      tx.crmActivity.count({ where: { leadId } }),
      tx.crmLead.findUniqueOrThrow({ where: { id: leadId }, select: { firstContactAt: true } }),
    ]);

    const score = scoreFromEntries(entries, now, config.windowDays);
    const scoredEver = entries.length > 0;
    const temperature = classifyTemperature(score, scoredEver && anyScore > 0, config.thresholds);
    const real = activities.filter((a) => !a.type.startsWith('INACTIVE_'));
    const lastActivity = real.reduce<Date | null>(
      (max, a) => (!max || a.occurredAt > max ? a.occurredAt : max),
      null,
    );
    const lastType =
      lastActivity !== null
        ? (real.find((a) => a.occurredAt.getTime() === lastActivity.getTime())?.type ?? null)
        : null;

    const tags = deriveTags({
      now,
      activities,
      contacted: lead.firstContactAt !== null,
      hasPaidPlan: subscription !== null,
      planEndsAt: subscription?.endsAt ?? null,
      openCallback: openCallback > 0,
      config,
    });
    await tx.crmLeadTag.deleteMany({ where: { leadId, tag: { notIn: tags.map((t) => t.tag) } } });
    for (const tag of tags) {
      await tx.crmLeadTag.upsert({
        where: { leadId_tag: { leadId, tag: tag.tag } },
        create: { leadId, tag: tag.tag, reason: tag.reason },
        update: { reason: tag.reason },
      });
    }

    await tx.crmLead.update({
      where: { id: leadId },
      data: {
        score,
        temperature,
        ...(lastActivity ? { lastActivityAt: lastActivity, lastActivityType: lastType } : {}),
      },
    });
    return { score, temperature, lastActivityAt: lastActivity };
  }

  /** Daily: inactivity deductions, then a refresh so scores and tags age out correctly. */
  async runDaily(now: Date): Promise<{ deductions: number; refreshed: number }> {
    const { config } = await this.config();
    const leads = await this.prisma.crmLead.findMany({
      where: { status: { notIn: TERMINAL }, lastActivityAt: { not: null }, doNotContact: false },
      select: { id: true, lastActivityAt: true, companyId: true },
    });
    let deductions = 0;
    const overrides = await this.prisma.crmScoringRule.findMany();
    const rules = mergeRules(overrides as never);
    for (const lead of leads) {
      const entries = await this.prisma.crmScoreEntry.findMany({
        where: { leadId: lead.id },
        select: { type: true, points: true, occurredAt: true },
      });
      const due = dueInactivity(lead.lastActivityAt, now, entries);
      await this.prisma.$transaction(async (tx) => {
        for (const type of due) {
          const rule = rules.get(type);
          if (!rule?.isEnabled) continue;
          await tx.crmScoreEntry.create({
            data: {
              leadId: lead.id,
              type,
              points: rule.points,
              reason: `${CRM_ACTIVITY_LABELS[type as CrmActivityType]} (${rule.points})`,
              occurredAt: now,
            },
          });
          await tx.crmActivity.create({
            data: {
              leadId: lead.id,
              userId: (
                await tx.crmLead.findUniqueOrThrow({
                  where: { id: lead.id },
                  select: { userId: true },
                })
              ).userId,
              type,
              points: rule.points,
              occurredAt: now,
              eventId: `daily:${type}:${lead.id}:${now.toISOString().slice(0, 10)}`,
            },
          });
          deductions += 1;
        }
        await this.refresh(tx, lead.id, lead.companyId, now, config);
      });
    }
    return { deductions, refreshed: leads.length };
  }

  /**
   * Whether a customer with no lead yet is a new registration (not an existing customer being
   * synced). True when their registration event is a live one, or has not been collected yet and
   * the account is only minutes old.
   */
  private async isNewRegistration(
    tx: Prisma.TransactionClient,
    user: { id: string; createdAt: Date },
    event: { type: string; historical: boolean },
    now: Date,
  ): Promise<boolean> {
    if (event.historical) return false;
    if (event.type === 'REGISTERED') return true;
    const registered = await tx.crmEvent.findUnique({
      where: { eventKey: `user.registered:${user.id}` },
      select: { historical: true },
    });
    if (registered) return !registered.historical;
    return now.getTime() - user.createdAt.getTime() < 15 * 60 * 1000;
  }

  private async nextAssignee(
    tx: Prisma.TransactionClient,
    mode: AssignmentMode,
  ): Promise<string | null> {
    const staff = await tx.crmStaff.findMany({
      where: { role: CrmStaffRole.TELECALLER, isActive: true, isAvailable: true },
      select: { userId: true },
    });
    if (staff.length === 0) return null;
    const candidates: AssignmentCandidate[] = [];
    for (const member of staff) {
      const [open, last] = await Promise.all([
        tx.crmLead.count({ where: { assignedToId: member.userId, status: { notIn: TERMINAL } } }),
        tx.crmLead.findFirst({
          where: { assignedToId: member.userId },
          orderBy: { assignedAt: 'desc' },
          select: { assignedAt: true },
        }),
      ]);
      candidates.push({ userId: member.userId, open, lastAssignedAt: last?.assignedAt ?? null });
    }
    return pickAssignee(candidates, mode);
  }

  /** The assignee, or every admin and sales manager while the lead is unassigned. */
  private async recipients(
    tx: Prisma.TransactionClient,
    assigneeId: string | null,
  ): Promise<string[]> {
    if (assigneeId) return [assigneeId];
    const [admins, managers] = await Promise.all([
      tx.user.findMany({ where: { role: Role.ADMIN, isBlocked: false }, select: { id: true } }),
      tx.crmStaff.findMany({
        where: { role: CrmStaffRole.SALES_MANAGER, isActive: true },
        select: { userId: true },
      }),
    ]);
    return [...new Set([...admins.map((a) => a.id), ...managers.map((m) => m.userId)])];
  }

  private async notify(jobs: AlertJob[]): Promise<void> {
    const rows = jobs.flatMap((job) =>
      job.userIds.map((userId) => ({
        userId,
        type: NotificationType.SYSTEM,
        title: job.title,
        body: job.body,
        link: job.link,
      })),
    );
    if (rows.length > 0) await this.prisma.notification.createMany({ data: rows });
  }
}

interface AlertJob {
  userIds: string[];
  title: string;
  body: string;
  link: string;
}

function labelOf(type: string): string {
  return CRM_ACTIVITY_LABELS[type as CrmActivityType] ?? type;
}
