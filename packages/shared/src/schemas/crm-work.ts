import { z } from 'zod';
import { CRM_CALL_OUTCOMES, OUTCOMES_NEEDING_FOLLOW_UP } from '../crm-work';
import { paginationQuery, queryText } from './common';
import {
  CRM_LEAD_STATUSES,
  CRM_STAFF_ROLES,
  CRM_TEMPERATURES,
  crmLeadRowSchema,
  crmTagSchema,
} from './crm';

/** Smart TeleCRM workflow API (ADR-0029): customer profile, calls, follow-ups, assignment, team. */

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/* ───────────── calls ───────────── */

export const logCallSchema = z
  .object({
    outcome: z.enum(CRM_CALL_OUTCOMES),
    /** When the call happened; defaults to now. Cannot be in the future. */
    calledAt: z.iso.datetime().optional(),
    /** Only when the telecaller knows it (typed in); never invented. */
    durationSeconds: z.int().min(0).max(36000).optional(),
    customerResponse: optionalText(1000),
    interest: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    requirements: optionalText(1000),
    notes: optionalText(2000),
    /** When to call next. Required for callbacks and follow-ups. */
    nextFollowUpAt: z.iso.datetime().optional(),
  })
  .refine(
    (call) =>
      !(OUTCOMES_NEEDING_FOLLOW_UP as readonly string[]).includes(call.outcome) ||
      Boolean(call.nextFollowUpAt),
    { error: 'Choose when to call back', path: ['nextFollowUpAt'] },
  );
export type LogCallInput = z.output<typeof logCallSchema>;

export const crmCallSchema = z.object({
  id: z.string(),
  calledAt: z.string(),
  outcome: z.enum(CRM_CALL_OUTCOMES),
  durationSeconds: z.int().nullable(),
  customerResponse: z.string().nullable(),
  interest: z.string().nullable(),
  requirements: z.string().nullable(),
  notes: z.string().nullable(),
  nextFollowUpAt: z.string().nullable(),
  caller: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
});
export type CrmCall = z.output<typeof crmCallSchema>;

export const crmCallQuerySchema = z.object({
  outcome: z.enum(CRM_CALL_OUTCOMES).optional(),
  callerId: queryText(40),
  /** Inclusive date range, YYYY-MM-DD in India time. */
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  ...paginationQuery,
});
export type CrmCallQuery = z.output<typeof crmCallQuerySchema>;

export const crmCallRowSchema = crmCallSchema.extend({
  lead: z.object({
    id: z.string(),
    name: z.string().nullable(),
    companyName: z.string().nullable(),
    phone: z.string().nullable(),
  }),
});
export type CrmCallRow = z.output<typeof crmCallRowSchema>;

/* ───────────── notes, status, assignment, follow-ups ───────────── */

export const addNoteSchema = z.object({ body: text(2000).min(1, 'Write a note') });
export type AddNoteInput = z.output<typeof addNoteSchema>;

export const crmNoteSchema = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: z.string(),
  author: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
});

export const changeStatusSchema = z.object({
  status: z.enum(CRM_LEAD_STATUSES),
  reason: optionalText(500),
});
export type ChangeStatusInput = z.output<typeof changeStatusSchema>;

export const assignLeadSchema = z.object({
  /** A team member's user id, or null to unassign. */
  assigneeId: z.string().min(1).max(40).nullable(),
  reason: optionalText(500),
});
export type AssignLeadInput = z.output<typeof assignLeadSchema>;

export const autoAssignSchema = z.object({
  mode: z.enum(['WORKLOAD', 'ROUND_ROBIN']).default('WORKLOAD'),
});
export type AutoAssignInput = z.output<typeof autoAssignSchema>;
export const autoAssignResultSchema = z.object({ assigned: z.int(), skipped: z.int() });

export const scheduleFollowUpSchema = z.object({
  dueAt: z.iso.datetime(),
  kind: z.enum(['FOLLOW_UP', 'CALLBACK']).default('FOLLOW_UP'),
  note: optionalText(500),
});
export type ScheduleFollowUpInput = z.output<typeof scheduleFollowUpSchema>;

export const completeFollowUpSchema = z.object({
  action: z.enum(['done', 'cancel']),
  note: optionalText(500),
});
export type CompleteFollowUpInput = z.output<typeof completeFollowUpSchema>;

export const CRM_FOLLOW_UP_WHEN = ['today', 'upcoming', 'overdue', 'callbacks'] as const;
export const crmFollowUpQuerySchema = z.object({
  when: z.enum(CRM_FOLLOW_UP_WHEN).default('today'),
  assignedToId: queryText(40),
  ...paginationQuery,
});
export type CrmFollowUpQuery = z.output<typeof crmFollowUpQuerySchema>;

export const crmFollowUpSchema = z.object({
  id: z.string(),
  kind: z.enum(['FIRST_CONTACT', 'FOLLOW_UP', 'CALLBACK']),
  status: z.enum(['OPEN', 'DONE', 'CANCELLED']),
  dueAt: z.string(),
  note: z.string().nullable(),
  completedAt: z.string().nullable(),
  assignee: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
});
export const crmFollowUpRowSchema = crmFollowUpSchema.extend({
  lead: z.object({
    id: z.string(),
    name: z.string().nullable(),
    companyName: z.string().nullable(),
    phone: z.string().nullable(),
    temperature: z.enum(CRM_TEMPERATURES),
    score: z.int(),
    status: z.enum(CRM_LEAD_STATUSES),
    doNotContact: z.boolean(),
  }),
});
export type CrmFollowUpRow = z.output<typeof crmFollowUpRowSchema>;

/* ───────────── customer 360 ───────────── */

export const crmLeadDetailSchema = z.object({
  lead: crmLeadRowSchema.extend({
    source: z.string(),
    firstContactAt: z.string().nullable(),
    firstContactDueAt: z.string().nullable(),
    convertedAt: z.string().nullable(),
  }),
  customer: z.object({
    name: z.string().nullable(),
    email: z.string(),
    phone: z.string().nullable(),
    emailVerified: z.boolean(),
    registeredAt: z.string(),
    lastLoginAt: z.string().nullable(),
    blocked: z.boolean(),
  }),
  company: z
    .object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      businessType: z.string(),
      city: z.string(),
      state: z.string(),
      gstNumber: z.string().nullable(),
      status: z.string(),
      isVerified: z.boolean(),
      isExporter: z.boolean(),
      products: z.object({ total: z.int(), active: z.int(), pending: z.int(), draft: z.int() }),
      recentProducts: z.array(
        z.object({ id: z.string(), name: z.string(), status: z.string(), createdAt: z.string() }),
      ),
    })
    .nullable(),
  buying: z.object({
    requirements: z.int(),
    enquiries: z.int(),
    recent: z.array(
      z.object({
        kind: z.enum(['requirement', 'enquiry']),
        id: z.string(),
        title: z.string(),
        status: z.string(),
        createdAt: z.string(),
      }),
    ),
  }),
  membership: z.object({
    current: z.object({ plan: z.string(), startsAt: z.string(), endsAt: z.string() }).nullable(),
    /** Razorpay-confirmed payments only. */
    payments: z.array(
      z.object({
        id: z.string(),
        description: z.string(),
        amountPaise: z.int(),
        method: z.string().nullable(),
        paidAt: z.string(),
      }),
    ),
    failedOrAbandoned: z.int(),
  }),
  logins: z.array(z.object({ at: z.string(), platform: z.string() })),
  timeline: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      label: z.string(),
      points: z.int(),
      occurredAt: z.string(),
    }),
  ),
  /** Score changes inside the scoring window, newest first, with the reason for each. */
  scoreEntries: z.array(
    z.object({ id: z.string(), reason: z.string(), points: z.int(), occurredAt: z.string() }),
  ),
  tags: z.array(crmTagSchema),
  calls: z.array(crmCallSchema),
  notes: z.array(crmNoteSchema),
  followUps: z.array(crmFollowUpSchema),
  assignments: z.array(
    z.object({
      id: z.string(),
      createdAt: z.string(),
      from: z.string().nullable(),
      to: z.string().nullable(),
      by: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
  statusHistory: z.array(
    z.object({
      id: z.string(),
      createdAt: z.string(),
      from: z.enum(CRM_LEAD_STATUSES).nullable(),
      to: z.enum(CRM_LEAD_STATUSES),
      by: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
  permissions: z.object({ canWrite: z.boolean(), canAssign: z.boolean() }),
});
export type CrmLeadDetail = z.output<typeof crmLeadDetailSchema>;

/* ───────────── team ───────────── */

export const crmTeamMemberSchema = z.object({
  userId: z.string(),
  name: z.string().nullable(),
  email: z.string(),
  role: z.enum(CRM_STAFF_ROLES),
  isActive: z.boolean(),
  isAvailable: z.boolean(),
  dailyCallTarget: z.int(),
  monthlySalesTarget: z.int(),
  callsToday: z.int(),
  openLeads: z.int(),
  converted: z.int(),
  overdue: z.int(),
});
export type CrmTeamMember = z.output<typeof crmTeamMemberSchema>;

export const addTeamMemberSchema = z.object({
  email: z.email().max(254),
  role: z.enum(CRM_STAFF_ROLES),
  dailyCallTarget: z.int().min(0).max(1000).optional(),
});
export type AddTeamMemberInput = z.output<typeof addTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({
  role: z.enum(CRM_STAFF_ROLES).optional(),
  isActive: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  dailyCallTarget: z.int().min(0).max(1000).optional(),
  monthlySalesTarget: z.int().min(0).max(100000000).optional(),
});
export type UpdateTeamMemberInput = z.output<typeof updateTeamMemberSchema>;
