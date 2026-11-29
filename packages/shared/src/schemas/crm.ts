import { z } from 'zod';
import { paginationQuery, queryText } from './common';

/**
 * Smart TeleCRM admin API (ADR-0028): the dashboard and the lead table. Staff see what their
 * CRM role allows; telecallers only ever see leads assigned to them.
 */

export const CRM_TEMPERATURES = ['UNSCORED', 'COLD', 'WARM', 'HOT', 'SUPER_HOT'] as const;
export const CRM_LEAD_STATUSES = [
  'NEW',
  'CONTACTED',
  'INTERESTED',
  'FOLLOW_UP',
  'PAYMENT_PENDING',
  'CONVERTED',
  'LOST',
  'DO_NOT_CONTACT',
] as const;
export const CRM_STAFF_ROLES = ['SALES_MANAGER', 'TELECALLER', 'VIEWER'] as const;

/** Ready-made filters behind the sidebar entries and the clickable dashboard cards. */
export const CRM_LEAD_VIEWS = [
  'all',
  'new_registrations',
  'super_hot',
  'hot',
  'warm',
  'cold',
  'unscored',
  'call_first',
  'mine',
  'unassigned',
  'converted',
  'membership_interested',
  'checkout_abandoned',
  'payment_failed',
  'overdue_followups',
] as const;
export type CrmLeadView = (typeof CRM_LEAD_VIEWS)[number];

export const CRM_LEAD_SORTS = ['newest', 'score', 'activity', 'priority'] as const;

export const crmLeadQuerySchema = z.object({
  view: z.enum(CRM_LEAD_VIEWS).default('all'),
  q: queryText(120),
  temperature: z.enum(CRM_TEMPERATURES).optional(),
  status: z.enum(CRM_LEAD_STATUSES).optional(),
  customerType: z.enum(['BUYER', 'SELLER']).optional(),
  assignedToId: queryText(40),
  tag: queryText(40),
  sort: z.enum(CRM_LEAD_SORTS).optional(),
  ...paginationQuery,
});
export type CrmLeadQuery = z.output<typeof crmLeadQuerySchema>;

export const crmTagSchema = z.object({ tag: z.string(), label: z.string(), reason: z.string() });

export const crmLeadRowSchema = z.object({
  id: z.string(),
  /** The existing customer (User) id. */
  customerId: z.string(),
  name: z.string().nullable(),
  companyName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string(),
  customerType: z.string(),
  businessType: z.string().nullable(),
  city: z.string().nullable(),
  registeredAt: z.string(),
  /** Name of the current paid plan, if any. */
  membership: z.string().nullable(),
  score: z.int(),
  temperature: z.enum(CRM_TEMPERATURES),
  status: z.enum(CRM_LEAD_STATUSES),
  tags: z.array(crmTagSchema),
  /** The reason the customer is hot, or why they are prioritised in the Call First queue. */
  reason: z.string().nullable(),
  latestActivity: z.object({ type: z.string(), label: z.string() }).nullable(),
  lastActivityAt: z.string().nullable(),
  assignedTo: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  lastCallAt: z.string().nullable(),
  nextFollowUpAt: z.string().nullable(),
  doNotContact: z.boolean(),
  /** Rank in the Call First queue (1 = call now); only set for view=call_first. */
  priority: z.int().nullable(),
});
export type CrmLeadRow = z.output<typeof crmLeadRowSchema>;

const seriesPoint = z.object({ day: z.string(), count: z.int() });

export const crmDashboardSchema = z.object({
  /** The signed-in person's CRM scope: ADMIN and managers see everything, telecallers their own. */
  scope: z.enum(['ALL', 'OWN']),
  totals: z.object({
    customers: z.int(),
    leads: z.int(),
    newToday: z.int(),
    unassigned: z.int(),
    converted: z.int(),
    /** Converted leads as a percentage of all leads, one decimal. */
    conversionRate: z.number(),
  }),
  temperatures: z.object({
    superHot: z.int(),
    hot: z.int(),
    warm: z.int(),
    cold: z.int(),
    unscored: z.int(),
  }),
  followUps: z.object({ pending: z.int(), callbacksToday: z.int(), overdue: z.int() }),
  intent: z.object({
    membershipInterested: z.int(),
    checkoutAbandoned: z.int(),
    paymentFailed: z.int(),
    callFirst: z.int(),
  }),
  /** Verified membership sales: payments Razorpay confirmed as paid, GST-inclusive. */
  sales: z.object({ count: z.int(), amountPaise: z.int() }),
  charts: z.object({
    registrations: z.array(seriesPoint),
    activity: z.array(seriesPoint),
    conversions: z.array(seriesPoint),
    salesPaise: z.array(seriesPoint),
  }),
  /** The caller's own working day. Null for admins, who are not on the calling team. */
  me: z
    .object({
      callsToday: z.int(),
      callsThisWeek: z.int(),
      dailyCallTarget: z.int(),
      /** Assigned leads nobody has spoken to yet. */
      toContact: z.int(),
      assignedToday: z.int(),
    })
    .nullable(),
  executives: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable(),
      role: z.enum(CRM_STAFF_ROLES),
      assigned: z.int(),
      open: z.int(),
      converted: z.int(),
      overdue: z.int(),
    }),
  ),
});
export type CrmDashboard = z.output<typeof crmDashboardSchema>;

export const crmMeSchema = z.object({
  role: z.enum(['ADMIN', ...CRM_STAFF_ROLES]),
  scope: z.enum(['ALL', 'OWN']),
});
export type CrmMe = z.output<typeof crmMeSchema>;
