import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AddNoteInput,
  type AddTeamMemberInput,
  type AssignLeadInput,
  type BulkAssignInput,
  type CrmLeadQuery,
  type AutoAssignInput,
  type ChangeStatusInput,
  type CompleteFollowUpInput,
  CRM_ACTIVITY_LABELS,
  type CrmActivityType,
  type CrmCall,
  type CrmCallQuery,
  type CrmCallRow,
  type CrmFollowUpQuery,
  type CrmFollowUpRow,
  type CrmLeadDetail,
  type CrmTeamMember,
  ERROR_CODES,
  type LogCallInput,
  type ScheduleFollowUpInput,
  type UpdateTeamMemberInput,
  outcomeEffect,
  pickAssignee,
  type AssignmentCandidate,
  CRM_SCORING_DEFAULTS,
} from '@digimart/shared';
import {
  CrmFollowUpKind,
  CrmFollowUpStatus,
  CrmLeadStatus,
  CrmStaffRole,
  NotificationType,
  PaymentStatus,
  Prisma,
  ProductStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { type CrmAccess } from './crm.guard';
import { CrmService } from './crm.service';

const CLOSED: CrmLeadStatus[] = [
  CrmLeadStatus.CONVERTED,
  CrmLeadStatus.LOST,
  CrmLeadStatus.DO_NOT_CONTACT,
];
const DAY_MS = 24 * 3600 * 1000;
const IST_OFFSET_MS = 5.5 * 3600 * 1000;

const ROLE_LABEL: Record<CrmStaffRole, string> = {
  TELECALLER: 'a telecalling executive',
  SALES_MANAGER: 'a sales manager',
  VIEWER: 'a read-only viewer',
};

const notFound = () =>
  new AppException(ERROR_CODES.NOT_FOUND, 'Lead not found.', HttpStatus.NOT_FOUND);
const forbidden = (message = 'You do not have permission to do this.') =>
  new AppException(ERROR_CODES.FORBIDDEN, message, HttpStatus.FORBIDDEN);
const badRequest = (message: string) =>
  new AppException(ERROR_CODES.BAD_REQUEST, message, HttpStatus.BAD_REQUEST);

function startOfIstDay(date: Date): Date {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - IST_OFFSET_MS);
}

/** Admins and sales managers hand out leads; telecallers and viewers cannot. */
const canAssign = (access: CrmAccess) => access.role === 'ADMIN' || access.role === 'SALES_MANAGER';

type Tx = Prisma.TransactionClient;

@Injectable()
export class CrmWorkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crm: CrmService,
    private readonly notifications: NotificationService,
  ) {}

  /* ───────────── guards ───────────── */

  private requireWrite(access: CrmAccess): void {
    if (!access.canWrite) throw forbidden('Your role can view the CRM but not change it.');
  }

  private requireAssigner(access: CrmAccess): void {
    if (!canAssign(access)) throw forbidden('Only admins and sales managers can assign leads.');
  }

  /** A lead the caller may see: telecallers only get their own, others get a plain "not found". */
  private async leadFor(access: CrmAccess, id: string, db: Tx | PrismaService = this.prisma) {
    const lead = await db.crmLead.findUnique({ where: { id } });
    if (!lead || (access.scope === 'OWN' && lead.assignedToId !== access.userId)) {
      throw notFound();
    }
    return lead;
  }

  private audit(
    tx: Tx,
    actorId: string,
    action: string,
    entityType: string,
    entityId: string,
    summary: string,
    metadata: Prisma.InputJsonObject = {},
  ) {
    return tx.crmAuditLog.create({
      data: { actorId, action, entityType, entityId, summary, metadata },
    });
  }

  /** Keeps the lead's next follow-up, and the callback tag, in step with its open follow-ups. */
  private async syncFollowUpState(tx: Tx, leadId: string): Promise<void> {
    const open = await tx.crmFollowUp.findMany({
      where: { leadId, status: CrmFollowUpStatus.OPEN },
      orderBy: { dueAt: 'asc' },
      select: { kind: true, dueAt: true },
    });
    await tx.crmLead.update({
      where: { id: leadId },
      data: { nextFollowUpAt: open[0]?.dueAt ?? null },
    });
    if (open.some((f) => f.kind === CrmFollowUpKind.CALLBACK)) {
      await tx.crmLeadTag.upsert({
        where: { leadId_tag: { leadId, tag: 'CALLBACK_REQUESTED' } },
        create: { leadId, tag: 'CALLBACK_REQUESTED', reason: 'The customer asked for a call back' },
        update: {},
      });
    } else {
      await tx.crmLeadTag.deleteMany({ where: { leadId, tag: 'CALLBACK_REQUESTED' } });
    }
  }

  private async notifyUsers(
    userIds: string[],
    title: string,
    body: string,
    link: string,
  ): Promise<void> {
    if (userIds.length === 0) return;
    await this.prisma.notification
      .createMany({
        data: userIds.map((userId) => ({
          userId,
          type: NotificationType.SYSTEM,
          title,
          body,
          link,
        })),
      })
      .catch(() => undefined);
  }

  /* ───────────── customer 360 ───────────── */

  async detail(access: CrmAccess, id: string, now = new Date()): Promise<CrmLeadDetail> {
    const lead = await this.leadFor(access, id);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: lead.userId },
      select: {
        name: true,
        email: true,
        phone: true,
        emailVerified: true,
        createdAt: true,
        lastLoginAt: true,
        isBlocked: true,
      },
    });
    const companyId = lead.companyId;
    const windowStart = new Date(now.getTime() - CRM_SCORING_DEFAULTS.windowDays * DAY_MS);
    const abandonedBefore = new Date(
      now.getTime() - CRM_SCORING_DEFAULTS.checkoutAbandonedAfterMinutes * 60 * 1000,
    );

    const [
      rows,
      company,
      productCounts,
      recentProducts,
      requirementCount,
      enquiryCount,
      recentRequirements,
      recentEnquiries,
      subscription,
      payments,
      failedOrAbandoned,
      logins,
      activities,
      scoreEntries,
      calls,
      notes,
      followUps,
      assignments,
      statusHistory,
    ] = await Promise.all([
      this.crm.rowsByIds([lead.id]),
      companyId
        ? this.prisma.company.findUnique({
            where: { id: companyId },
            select: {
              id: true,
              name: true,
              slug: true,
              businessType: true,
              city: true,
              state: true,
              gstNumber: true,
              status: true,
              isVerified: true,
              isExporter: true,
            },
          })
        : Promise.resolve(null),
      companyId
        ? this.prisma.product.groupBy({
            by: ['status'],
            where: { companyId },
            _count: true,
          })
        : Promise.resolve([]),
      companyId
        ? this.prisma.product.findMany({
            where: { companyId },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { id: true, name: true, status: true, createdAt: true },
          })
        : Promise.resolve([]),
      this.prisma.requirement.count({ where: { buyerId: lead.userId } }),
      this.prisma.enquiry.count({ where: { buyerId: lead.userId } }),
      this.prisma.requirement.findMany({
        where: { buyerId: lead.userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, title: true, status: true, createdAt: true },
      }),
      this.prisma.enquiry.findMany({
        where: { buyerId: lead.userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          status: true,
          createdAt: true,
          company: { select: { name: true } },
          product: { select: { name: true } },
        },
      }),
      companyId
        ? this.prisma.subscription.findFirst({
            where: { companyId, status: SubscriptionStatus.ACTIVE, endsAt: { gt: now } },
            orderBy: { endsAt: 'desc' },
            select: { startsAt: true, endsAt: true, plan: { select: { name: true } } },
          })
        : Promise.resolve(null),
      // Verified payments only: Razorpay confirmed them.
      this.prisma.payment.findMany({
        where: {
          userId: lead.userId,
          status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] },
        },
        orderBy: { paidAt: 'desc' },
        take: 20,
        select: { id: true, description: true, amountPaise: true, method: true, paidAt: true },
      }),
      this.prisma.payment.count({
        where: {
          userId: lead.userId,
          OR: [
            { status: PaymentStatus.FAILED },
            { status: PaymentStatus.CREATED, createdAt: { lt: abandonedBefore } },
          ],
        },
      }),
      this.prisma.refreshToken.findMany({
        where: { userId: lead.userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { createdAt: true, platform: true },
      }),
      this.prisma.crmActivity.findMany({
        where: { leadId: lead.id },
        orderBy: { occurredAt: 'desc' },
        take: 100,
        select: { id: true, type: true, points: true, occurredAt: true },
      }),
      this.prisma.crmScoreEntry.findMany({
        where: { leadId: lead.id, occurredAt: { gt: windowStart } },
        orderBy: { occurredAt: 'desc' },
        take: 100,
        select: { id: true, reason: true, points: true, occurredAt: true },
      }),
      this.prisma.crmCallLog.findMany({
        where: { leadId: lead.id },
        orderBy: { calledAt: 'desc' },
        take: 50,
        include: { caller: { select: { id: true, name: true } } },
      }),
      this.prisma.crmNote.findMany({
        where: { leadId: lead.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { author: { select: { id: true, name: true } } },
      }),
      this.prisma.crmFollowUp.findMany({
        where: { leadId: lead.id },
        orderBy: { dueAt: 'desc' },
        take: 50,
        include: { assignee: { select: { id: true, name: true } } },
      }),
      this.prisma.crmAssignment.findMany({
        where: { leadId: lead.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          fromUser: { select: { name: true, email: true } },
          toUser: { select: { name: true, email: true } },
          actor: { select: { name: true, email: true } },
        },
      }),
      this.prisma.crmStatusHistory.findMany({
        where: { leadId: lead.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { actor: { select: { name: true, email: true } } },
      }),
    ]);

    const row = rows[0];
    if (!row) throw notFound();
    const count = (status: ProductStatus) =>
      productCounts.find((p) => p.status === status)?._count ?? 0;
    const label = (u: { name: string | null; email: string } | null) => u?.name ?? u?.email ?? null;
    const iso = (d: Date | null) => d?.toISOString() ?? null;

    return {
      lead: {
        ...row,
        source: lead.source,
        firstContactAt: iso(lead.firstContactAt),
        firstContactDueAt: iso(lead.firstContactDueAt),
        convertedAt: iso(lead.convertedAt),
      },
      customer: {
        name: user.name,
        email: user.email,
        phone: user.phone,
        emailVerified: user.emailVerified !== null,
        registeredAt: user.createdAt.toISOString(),
        lastLoginAt: iso(user.lastLoginAt),
        blocked: user.isBlocked,
      },
      company: company
        ? {
            ...company,
            products: {
              total: productCounts.reduce((sum, p) => sum + p._count, 0),
              active: count(ProductStatus.ACTIVE),
              pending: count(ProductStatus.PENDING),
              draft: count(ProductStatus.DRAFT),
            },
            recentProducts: recentProducts.map((p) => ({
              id: p.id,
              name: p.name,
              status: p.status,
              createdAt: p.createdAt.toISOString(),
            })),
          }
        : null,
      buying: {
        requirements: requirementCount,
        enquiries: enquiryCount,
        recent: [
          ...recentRequirements.map((r) => ({
            kind: 'requirement' as const,
            id: r.id,
            title: r.title,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
          })),
          ...recentEnquiries.map((e) => ({
            kind: 'enquiry' as const,
            id: e.id,
            title: `Enquiry to ${e.company.name}${e.product ? ` about ${e.product.name}` : ''}`,
            status: e.status,
            createdAt: e.createdAt.toISOString(),
          })),
        ]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 8),
      },
      membership: {
        current: subscription
          ? {
              plan: subscription.plan.name,
              startsAt: subscription.startsAt.toISOString(),
              endsAt: subscription.endsAt.toISOString(),
            }
          : null,
        payments: payments.flatMap((p) =>
          p.paidAt
            ? [
                {
                  id: p.id,
                  description: p.description,
                  amountPaise: p.amountPaise,
                  method: p.method,
                  paidAt: p.paidAt.toISOString(),
                },
              ]
            : [],
        ),
        failedOrAbandoned,
      },
      logins: logins.map((l) => ({ at: l.createdAt.toISOString(), platform: l.platform })),
      timeline: activities.map((a) => ({
        id: a.id,
        type: a.type,
        label: CRM_ACTIVITY_LABELS[a.type as CrmActivityType] ?? a.type,
        points: a.points,
        occurredAt: a.occurredAt.toISOString(),
      })),
      scoreEntries: scoreEntries.map((e) => ({
        id: e.id,
        reason: e.reason,
        points: e.points,
        occurredAt: e.occurredAt.toISOString(),
      })),
      tags: row.tags,
      calls: calls.map((call) => this.toCall(call)),
      notes: notes.map((n) => ({
        id: n.id,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
        author: n.author,
      })),
      followUps: followUps.map((f) => ({
        id: f.id,
        kind: f.kind,
        status: f.status,
        dueAt: f.dueAt.toISOString(),
        note: f.note,
        completedAt: iso(f.completedAt),
        assignee: f.assignee,
      })),
      assignments: assignments.map((a) => ({
        id: a.id,
        createdAt: a.createdAt.toISOString(),
        from: label(a.fromUser),
        to: label(a.toUser),
        by: label(a.actor),
        reason: a.reason,
      })),
      statusHistory: statusHistory.map((s) => ({
        id: s.id,
        createdAt: s.createdAt.toISOString(),
        from: s.fromStatus,
        to: s.toStatus,
        by: label(s.actor),
        reason: s.reason,
      })),
      permissions: { canWrite: access.canWrite, canAssign: canAssign(access) },
    };
  }

  private toCall(call: {
    id: string;
    calledAt: Date;
    outcome: CrmCall['outcome'];
    durationSeconds: number | null;
    customerResponse: string | null;
    interest: string | null;
    requirements: string | null;
    notes: string | null;
    nextFollowUpAt: Date | null;
    caller: { id: string; name: string | null } | null;
  }): CrmCall {
    return {
      id: call.id,
      calledAt: call.calledAt.toISOString(),
      outcome: call.outcome,
      durationSeconds: call.durationSeconds,
      customerResponse: call.customerResponse,
      interest: call.interest,
      requirements: call.requirements,
      notes: call.notes,
      nextFollowUpAt: call.nextFollowUpAt?.toISOString() ?? null,
      caller: call.caller,
    };
  }

  /* ───────────── calls ───────────── */

  async logCall(access: CrmAccess, leadId: string, input: LogCallInput, now = new Date()) {
    this.requireWrite(access);
    const calledAt = input.calledAt ? new Date(input.calledAt) : now;
    if (calledAt.getTime() > now.getTime() + 5 * 60 * 1000) {
      throw badRequest('A call cannot be logged in the future.');
    }
    const nextAt = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null;
    if (nextAt && nextAt.getTime() <= now.getTime() - 60 * 1000) {
      throw badRequest('Choose a time in the future for the next call.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const lead = await this.leadFor(access, leadId, tx);
      if (lead.doNotContact) {
        throw new AppException(
          ERROR_CODES.CONFLICT,
          'This customer asked not to be contacted.',
          HttpStatus.CONFLICT,
        );
      }
      const effect = outcomeEffect(input.outcome, lead.status);
      const call = await tx.crmCallLog.create({
        data: {
          leadId,
          callerId: access.userId,
          outcome: input.outcome,
          calledAt,
          durationSeconds: input.durationSeconds ?? null,
          customerResponse: input.customerResponse ?? null,
          interest: input.interest ?? null,
          requirements: input.requirements ?? null,
          notes: input.notes ?? null,
          nextFollowUpAt: nextAt,
          provider: 'manual',
        },
        include: { caller: { select: { id: true, name: true } } },
      });

      const leadData: Prisma.CrmLeadUncheckedUpdateInput = {};
      if (!lead.lastCallAt || calledAt > lead.lastCallAt) leadData.lastCallAt = calledAt;
      if (effect.contacted && !lead.firstContactAt) leadData.firstContactAt = calledAt;
      if (effect.status && effect.status !== lead.status) {
        leadData.status = effect.status;
        if (effect.status === 'CONVERTED') leadData.convertedAt = calledAt;
        await tx.crmStatusHistory.create({
          data: {
            leadId,
            fromStatus: lead.status,
            toStatus: effect.status,
            actorId: access.userId,
            reason: `Call: ${input.outcome.toLowerCase().replace(/_/g, ' ')}`,
          },
        });
      }
      if (effect.doNotContact) leadData.doNotContact = true;
      if (Object.keys(leadData).length > 0) {
        await tx.crmLead.update({ where: { id: leadId }, data: leadData });
      }

      if (effect.doNotContact) {
        await tx.crmFollowUp.updateMany({
          where: { leadId, status: CrmFollowUpStatus.OPEN },
          data: { status: CrmFollowUpStatus.CANCELLED, completedAt: now },
        });
      } else {
        // A first contact closes the first-contact task; any follow-up that was due is now dealt with.
        if (effect.contacted) {
          await tx.crmFollowUp.updateMany({
            where: { leadId, status: CrmFollowUpStatus.OPEN, kind: CrmFollowUpKind.FIRST_CONTACT },
            data: { status: CrmFollowUpStatus.DONE, completedAt: now },
          });
        }
        await tx.crmFollowUp.updateMany({
          where: {
            leadId,
            status: CrmFollowUpStatus.OPEN,
            kind: { in: [CrmFollowUpKind.FOLLOW_UP, CrmFollowUpKind.CALLBACK] },
            dueAt: { lte: now },
          },
          data: { status: CrmFollowUpStatus.DONE, completedAt: now },
        });
        if (nextAt) {
          await tx.crmFollowUp.create({
            data: {
              leadId,
              kind:
                effect.followUpKind === 'CALLBACK'
                  ? CrmFollowUpKind.CALLBACK
                  : CrmFollowUpKind.FOLLOW_UP,
              dueAt: nextAt,
              assigneeId:
                lead.assignedToId ?? (access.role === 'TELECALLER' ? access.userId : null),
              note: input.notes ?? null,
            },
          });
        }
      }
      await this.syncFollowUpState(tx, leadId);
      if (effect.contacted || lead.firstContactAt) {
        await tx.crmLeadTag.deleteMany({ where: { leadId, tag: 'NEW_REGISTRATION' } });
      }
      return call;
    });
    return this.toCall(created);
  }

  async calls(
    access: CrmAccess,
    query: CrmCallQuery,
    page: PageRequest,
  ): Promise<{ items: CrmCallRow[]; total: number }> {
    const where: Prisma.CrmCallLogWhereInput = {
      ...(access.scope === 'OWN'
        ? { callerId: access.userId }
        : query.callerId
          ? { callerId: query.callerId }
          : {}),
      ...(query.outcome ? { outcome: query.outcome } : {}),
      ...(query.from || query.to
        ? {
            calledAt: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00+05:30`) } : {}),
              ...(query.to
                ? { lt: new Date(new Date(`${query.to}T00:00:00+05:30`).getTime() + DAY_MS) }
                : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.crmCallLog.findMany({
        where,
        orderBy: [{ calledAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        include: {
          caller: { select: { id: true, name: true } },
          lead: { select: { id: true, name: true, companyName: true, phone: true } },
        },
      }),
      this.prisma.crmCallLog.count({ where }),
    ]);
    return { items: rows.map((r) => ({ ...this.toCall(r), lead: r.lead })), total };
  }

  /* ───────────── notes, status ───────────── */

  async addNote(access: CrmAccess, leadId: string, input: AddNoteInput) {
    this.requireWrite(access);
    await this.leadFor(access, leadId);
    const note = await this.prisma.crmNote.create({
      data: { leadId, authorId: access.userId, body: input.body },
      include: { author: { select: { id: true, name: true } } },
    });
    return {
      id: note.id,
      body: note.body,
      createdAt: note.createdAt.toISOString(),
      author: note.author,
    };
  }

  async changeStatus(
    access: CrmAccess,
    leadId: string,
    input: ChangeStatusInput,
    now = new Date(),
  ) {
    this.requireWrite(access);
    await this.prisma.$transaction(async (tx) => {
      const lead = await this.leadFor(access, leadId, tx);
      if (lead.status === input.status) return;
      // Taking a customer off the do-not-contact list is a manager decision.
      if (
        lead.doNotContact &&
        input.status !== CrmLeadStatus.DO_NOT_CONTACT &&
        !canAssign(access)
      ) {
        throw forbidden('Only an admin or sales manager can allow contact again.');
      }
      const data: Prisma.CrmLeadUncheckedUpdateInput = { status: input.status };
      if (input.status === CrmLeadStatus.CONVERTED) data.convertedAt = now;
      if (input.status === CrmLeadStatus.DO_NOT_CONTACT) data.doNotContact = true;
      else if (lead.doNotContact) data.doNotContact = false;
      await tx.crmLead.update({ where: { id: leadId }, data });
      await tx.crmStatusHistory.create({
        data: {
          leadId,
          fromStatus: lead.status,
          toStatus: input.status,
          actorId: access.userId,
          reason: input.reason ?? null,
        },
      });
      if (input.status === CrmLeadStatus.DO_NOT_CONTACT) {
        await tx.crmFollowUp.updateMany({
          where: { leadId, status: CrmFollowUpStatus.OPEN },
          data: { status: CrmFollowUpStatus.CANCELLED, completedAt: now },
        });
        await this.syncFollowUpState(tx, leadId);
      }
      await this.audit(
        tx,
        access.userId,
        'lead.status',
        'lead',
        leadId,
        `Status ${lead.status} to ${input.status}`,
        {
          from: lead.status,
          to: input.status,
        },
      );
    });
    return { ok: true as const };
  }

  /* ───────────── assignment ───────────── */

  private async assertAssignee(db: Tx | PrismaService, userId: string) {
    const staff = await db.crmStaff.findUnique({
      where: { userId },
      select: { role: true, isActive: true },
    });
    if (!staff?.isActive || staff.role === CrmStaffRole.VIEWER) {
      throw badRequest('Leads can only be assigned to active telecallers or sales managers.');
    }
  }

  async assign(access: CrmAccess, leadId: string, input: AssignLeadInput, now = new Date()) {
    this.requireAssigner(access);
    const result = await this.prisma.$transaction(async (tx) => {
      const lead = await this.leadFor(access, leadId, tx);
      if (input.assigneeId) await this.assertAssignee(tx, input.assigneeId);
      if (lead.assignedToId === input.assigneeId) return null;
      await tx.crmLead.update({
        where: { id: leadId },
        data: { assignedToId: input.assigneeId, assignedAt: input.assigneeId ? now : null },
      });
      await tx.crmFollowUp.updateMany({
        where: { leadId, status: CrmFollowUpStatus.OPEN },
        data: { assigneeId: input.assigneeId },
      });
      await tx.crmAssignment.create({
        data: {
          leadId,
          fromUserId: lead.assignedToId,
          toUserId: input.assigneeId,
          actorId: access.userId,
          reason: input.reason ?? null,
        },
      });
      await this.audit(tx, access.userId, 'lead.assign', 'lead', leadId, 'Lead assigned', {
        from: lead.assignedToId,
        to: input.assigneeId,
      });
      return lead;
    });
    if (result && input.assigneeId) {
      await this.notifyUsers(
        [input.assigneeId],
        'New lead assigned',
        `${result.name ?? result.email} was assigned to you.`,
        `/admin/telecrm/leads/${leadId}`,
      );
    }
    return { ok: true as const };
  }

  /** Hands every unassigned, callable lead to the available telecallers. */
  async autoAssign(access: CrmAccess, input: AutoAssignInput, now = new Date()) {
    this.requireAssigner(access);
    const staff = await this.prisma.crmStaff.findMany({
      where: { role: CrmStaffRole.TELECALLER, isActive: true, isAvailable: true },
      select: { userId: true },
    });
    const leads = await this.prisma.crmLead.findMany({
      where: { assignedToId: null, status: { notIn: CLOSED }, doNotContact: false },
      orderBy: { registeredAt: 'asc' },
      take: 500,
      select: { id: true },
    });
    if (staff.length === 0) return { assigned: 0, skipped: leads.length };

    const candidates = new Map<string, AssignmentCandidate>();
    for (const member of staff) {
      const [open, last] = await Promise.all([
        this.prisma.crmLead.count({
          where: { assignedToId: member.userId, status: { notIn: CLOSED } },
        }),
        this.prisma.crmLead.findFirst({
          where: { assignedToId: member.userId },
          orderBy: { assignedAt: 'desc' },
          select: { assignedAt: true },
        }),
      ]);
      candidates.set(member.userId, {
        userId: member.userId,
        open,
        lastAssignedAt: last?.assignedAt ?? null,
      });
    }

    const given = new Map<string, number>();
    await this.prisma.$transaction(
      async (tx) => {
        for (const lead of leads) {
          const picked = pickAssignee([...candidates.values()], input.mode);
          if (!picked) break;
          await tx.crmLead.update({
            where: { id: lead.id },
            data: { assignedToId: picked, assignedAt: now },
          });
          await tx.crmFollowUp.updateMany({
            where: { leadId: lead.id, status: CrmFollowUpStatus.OPEN },
            data: { assigneeId: picked },
          });
          await tx.crmAssignment.create({
            data: {
              leadId: lead.id,
              toUserId: picked,
              actorId: access.userId,
              reason: 'Auto-assigned',
            },
          });
          const current = candidates.get(picked) as AssignmentCandidate;
          candidates.set(picked, { ...current, open: current.open + 1, lastAssignedAt: now });
          given.set(picked, (given.get(picked) ?? 0) + 1);
        }
        await this.audit(
          tx,
          access.userId,
          'lead.auto-assign',
          'lead',
          'bulk',
          `Auto-assigned ${leads.length} leads`,
          {
            mode: input.mode,
            assigned: [...given.values()].reduce((a, b) => a + b, 0),
          },
        );
      },
      { timeout: 30000 },
    );
    for (const [userId, n] of given) {
      await this.notifyUsers(
        [userId],
        'New leads assigned',
        `${n} new lead${n === 1 ? ' was' : 's were'} assigned to you.`,
        '/admin/telecrm/leads?view=mine',
      );
    }
    const assigned = [...given.values()].reduce((a, b) => a + b, 0);
    return { assigned, skipped: leads.length - assigned };
  }

  /**
   * Hands a batch of leads, with their whole calling history, to one employee: the leads picked
   * in the table, or every lead matching the current view and filters (up to 500). Closed and
   * do-not-contact leads, and leads the employee already has, are skipped.
   */
  async bulkAssign(access: CrmAccess, input: BulkAssignInput, now = new Date()) {
    this.requireAssigner(access);
    if (input.assigneeId) await this.assertAssignee(this.prisma, input.assigneeId);

    let ids: string[];
    let remaining = 0;
    if (input.leadIds) {
      ids = [...new Set(input.leadIds)];
    } else {
      const filter = input.filter as NonNullable<BulkAssignInput['filter']>;
      const query = { ...filter, limit: 50 } as CrmLeadQuery;
      const found = await this.crm.leads(access, query, { offset: 0, limit: 500, page: 1 }, now);
      ids = found.items.map((lead) => lead.id);
      remaining = Math.max(0, found.total - ids.length);
    }
    const leads = await this.prisma.crmLead.findMany({
      where: { id: { in: ids } },
      select: { id: true, status: true, doNotContact: true, assignedToId: true },
    });
    const eligible = leads.filter(
      (lead) =>
        !CLOSED.includes(lead.status) &&
        !lead.doNotContact &&
        lead.assignedToId !== input.assigneeId,
    );
    const eligibleIds = eligible.map((lead) => lead.id);

    if (eligible.length > 0) {
      await this.prisma.$transaction(
        async (tx) => {
          await tx.crmLead.updateMany({
            where: { id: { in: eligibleIds } },
            data: { assignedToId: input.assigneeId, assignedAt: input.assigneeId ? now : null },
          });
          await tx.crmFollowUp.updateMany({
            where: { leadId: { in: eligibleIds }, status: CrmFollowUpStatus.OPEN },
            data: { assigneeId: input.assigneeId },
          });
          await tx.crmAssignment.createMany({
            data: eligible.map((lead) => ({
              leadId: lead.id,
              fromUserId: lead.assignedToId,
              toUserId: input.assigneeId,
              actorId: access.userId,
              reason: input.reason ?? 'Assigned in bulk',
            })),
          });
          await this.audit(
            tx,
            access.userId,
            'lead.bulk-assign',
            'lead',
            'bulk',
            `Assigned ${eligible.length} leads`,
            { assigneeId: input.assigneeId, count: eligible.length },
          );
        },
        { timeout: 30000 },
      );
      if (input.assigneeId) {
        await this.notifyUsers(
          [input.assigneeId],
          'New leads assigned',
          `${eligible.length} lead${eligible.length === 1 ? ' was' : 's were'} assigned to you.`,
          '/admin/telecrm/leads?view=mine',
        );
      }
    }
    return {
      matched: leads.length,
      assigned: eligible.length,
      skipped: leads.length - eligible.length,
      remaining,
    };
  }

  /* ───────────── follow-ups ───────────── */

  async scheduleFollowUp(
    access: CrmAccess,
    leadId: string,
    input: ScheduleFollowUpInput,
    now = new Date(),
  ) {
    this.requireWrite(access);
    const dueAt = new Date(input.dueAt);
    if (dueAt.getTime() <= now.getTime() - 60 * 1000)
      throw badRequest('Choose a time in the future.');
    await this.prisma.$transaction(async (tx) => {
      const lead = await this.leadFor(access, leadId, tx);
      if (lead.doNotContact) {
        throw new AppException(
          ERROR_CODES.CONFLICT,
          'This customer asked not to be contacted.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.crmFollowUp.create({
        data: {
          leadId,
          kind: input.kind === 'CALLBACK' ? CrmFollowUpKind.CALLBACK : CrmFollowUpKind.FOLLOW_UP,
          dueAt,
          note: input.note ?? null,
          assigneeId: lead.assignedToId ?? (access.role === 'TELECALLER' ? access.userId : null),
        },
      });
      await this.syncFollowUpState(tx, leadId);
    });
    return { ok: true as const };
  }

  async completeFollowUp(
    access: CrmAccess,
    followUpId: string,
    input: CompleteFollowUpInput,
    now = new Date(),
  ) {
    this.requireWrite(access);
    await this.prisma.$transaction(async (tx) => {
      const followUp = await tx.crmFollowUp.findUnique({ where: { id: followUpId } });
      if (!followUp) throw notFound();
      await this.leadFor(access, followUp.leadId, tx);
      await tx.crmFollowUp.update({
        where: { id: followUpId },
        data: {
          status: input.action === 'done' ? CrmFollowUpStatus.DONE : CrmFollowUpStatus.CANCELLED,
          completedAt: now,
          ...(input.note ? { note: input.note } : {}),
        },
      });
      await this.syncFollowUpState(tx, followUp.leadId);
    });
    return { ok: true as const };
  }

  async followUps(
    access: CrmAccess,
    query: CrmFollowUpQuery,
    page: PageRequest,
    now = new Date(),
  ): Promise<{ items: CrmFollowUpRow[]; total: number }> {
    const today = startOfIstDay(now);
    const tomorrow = new Date(today.getTime() + DAY_MS);
    const dueAt: Prisma.DateTimeFilter | undefined =
      query.when === 'today'
        ? { gte: today, lt: tomorrow }
        : query.when === 'upcoming'
          ? { gte: tomorrow }
          : query.when === 'overdue'
            ? { lt: now }
            : undefined;
    const where: Prisma.CrmFollowUpWhereInput = {
      status: CrmFollowUpStatus.OPEN,
      ...(dueAt ? { dueAt } : {}),
      ...(query.when === 'callbacks' ? { kind: CrmFollowUpKind.CALLBACK } : {}),
      lead: {
        doNotContact: false,
        ...(access.scope === 'OWN'
          ? { assignedToId: access.userId }
          : query.assignedToId
            ? { assignedToId: query.assignedToId }
            : {}),
      },
    };
    const [rows, total] = await Promise.all([
      this.prisma.crmFollowUp.findMany({
        where,
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        skip: page.offset,
        take: page.limit,
        include: {
          assignee: { select: { id: true, name: true } },
          lead: {
            select: {
              id: true,
              name: true,
              companyName: true,
              phone: true,
              temperature: true,
              score: true,
              status: true,
              doNotContact: true,
            },
          },
        },
      }),
      this.prisma.crmFollowUp.count({ where }),
    ]);
    return {
      items: rows.map((f) => ({
        id: f.id,
        kind: f.kind,
        status: f.status,
        dueAt: f.dueAt.toISOString(),
        note: f.note,
        completedAt: f.completedAt?.toISOString() ?? null,
        assignee: f.assignee,
        lead: f.lead,
      })),
      total,
    };
  }

  /* ───────────── team ───────────── */

  async team(access: CrmAccess, now = new Date()): Promise<CrmTeamMember[]> {
    if (access.scope === 'OWN')
      throw forbidden('The team list is for admins, managers and viewers.');
    const today = startOfIstDay(now);
    const staff = await this.prisma.crmStaff.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      include: { user: { select: { name: true, email: true } } },
    });
    return Promise.all(
      staff.map(async (member) => {
        const mine: Prisma.CrmLeadWhereInput = { assignedToId: member.userId };
        const [callsToday, openLeads, converted, overdue] = await Promise.all([
          this.prisma.crmCallLog.count({
            where: { callerId: member.userId, calledAt: { gte: today } },
          }),
          this.prisma.crmLead.count({ where: { ...mine, status: { notIn: CLOSED } } }),
          this.prisma.crmLead.count({ where: { ...mine, status: CrmLeadStatus.CONVERTED } }),
          this.prisma.crmFollowUp.count({
            where: { status: CrmFollowUpStatus.OPEN, dueAt: { lt: now }, lead: mine },
          }),
        ]);
        return {
          userId: member.userId,
          name: member.user.name,
          email: member.user.email,
          role: member.role,
          isActive: member.isActive,
          isAvailable: member.isAvailable,
          dailyCallTarget: member.dailyCallTarget,
          monthlySalesTarget: member.monthlySalesTarget,
          callsToday,
          openLeads,
          converted,
          overdue,
        };
      }),
    );
  }

  private requireAdmin(access: CrmAccess): void {
    if (access.role !== 'ADMIN') throw forbidden('Only admins can manage the team.');
  }

  async addMember(access: CrmAccess, input: AddTeamMemberInput) {
    this.requireAdmin(access);
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      select: { id: true, role: true, isBlocked: true, crmStaff: { select: { id: true } } },
    });
    if (!user && !input.name) {
      throw badRequest('Enter their name so we can create their Digimart 360 account.');
    }
    if (user?.role === Role.ADMIN) {
      throw new AppException(
        ERROR_CODES.CONFLICT,
        'Admins already have full CRM access.',
        HttpStatus.CONFLICT,
      );
    }
    if (user?.isBlocked) throw badRequest('That account is blocked.');
    if (user?.crmStaff) {
      throw new AppException(
        ERROR_CODES.CONFLICT,
        'That person is already on the team.',
        HttpStatus.CONFLICT,
      );
    }
    const email = input.email.toLowerCase();
    const result = await this.prisma.$transaction(async (tx) => {
      // The account is created in the same transaction as the team record, so the CRM never sees
      // the new employee as a customer.
      const account =
        user ??
        (await tx.user.create({
          data: { email, name: input.name ?? null, phone: input.phone ?? null },
          select: { id: true },
        }));
      await tx.crmStaff.create({
        data: {
          userId: account.id,
          role: input.role,
          ...(input.dailyCallTarget !== undefined
            ? { dailyCallTarget: input.dailyCallTarget }
            : {}),
        },
      });
      // Staff are colleagues, not customers: their own lead is closed out of the queues.
      await tx.crmLead.updateMany({
        where: { userId: account.id, status: { notIn: CLOSED } },
        data: { status: CrmLeadStatus.LOST, assignedToId: null },
      });
      await this.audit(
        tx,
        access.userId,
        'team.add',
        'user',
        account.id,
        `Added to the CRM team as ${input.role}`,
        { role: input.role, accountCreated: user === null },
      );
      return { userId: account.id, accountCreated: user === null };
    });

    // Tell them how to sign in. A failed email never undoes the change.
    await this.notifications.notify({
      userId: result.accountCreated ? null : result.userId,
      email,
      type: NotificationType.ACCOUNT,
      title: 'You have been added to the Digimart 360 sales team',
      body: `You can now work leads and calls in Smart TeleCRM as ${ROLE_LABEL[input.role]}. Sign in with this email address: we will send you a one-time code.`,
      // Telecallers land in their own calling panel; managers and viewers in the CRM.
      link:
        input.role === CrmStaffRole.TELECALLER
          ? '/login?callbackUrl=/telecaller'
          : '/login?callbackUrl=/admin/telecrm',
      ctaLabel: 'Sign in',
    });
    return { ok: true as const, accountCreated: result.accountCreated };
  }

  async updateMember(access: CrmAccess, userId: string, input: UpdateTeamMemberInput) {
    this.requireAdmin(access);
    const current = await this.prisma.crmStaff.findUnique({ where: { userId } });
    if (!current)
      throw new AppException(ERROR_CODES.NOT_FOUND, 'Team member not found.', HttpStatus.NOT_FOUND);
    await this.prisma.$transaction(async (tx) => {
      await tx.crmStaff.update({ where: { userId }, data: input });
      await this.audit(tx, access.userId, 'team.update', 'user', userId, 'Team member updated', {
        changes: JSON.parse(JSON.stringify(input)) as Prisma.InputJsonObject,
      });
    });
    return { ok: true as const };
  }
}
