/**
 * Smart TeleCRM rules (ADR-0028): activity types, default scoring, temperature thresholds and the
 * intent tags. Everything here is a pure function of its inputs, so the worker (which writes
 * scores) and the admin screens (which show the reasons) agree, and it is easy to test.
 */

export const CRM_ACTIVITY_TYPES = [
  'REGISTERED',
  'LOGIN',
  'EMAIL_VERIFIED',
  'MOBILE_VERIFIED',
  'PROFILE_COMPLETED',
  'PRODUCT_SEARCHED',
  'PRODUCT_VIEWED',
  'PRODUCT_UPLOADED',
  'PRODUCT_PUBLISHED',
  'ENQUIRY_SUBMITTED',
  'REQUIREMENT_POSTED',
  'SUPPLIER_CONTACTED',
  'MESSAGE_SENT',
  'CALLBACK_REQUESTED',
  'REPEAT_VISIT',
  'MEMBERSHIP_VIEWED',
  'PLAN_SELECTED',
  'CHECKOUT_INITIATED',
  'CHECKOUT_ABANDONED',
  'PAYMENT_FAILED',
  'MEMBERSHIP_PURCHASED',
  'MEMBERSHIP_EXPIRING',
  'MEMBERSHIP_EXPIRED',
  'INACTIVE_7_DAYS',
  'INACTIVE_15_DAYS',
  'INACTIVE_30_DAYS',
] as const;
export type CrmActivityType = (typeof CRM_ACTIVITY_TYPES)[number];

export const CRM_ACTIVITY_LABELS: Record<CrmActivityType, string> = {
  REGISTERED: 'New registration',
  LOGIN: 'Signed in',
  EMAIL_VERIFIED: 'Email verified',
  MOBILE_VERIFIED: 'Mobile verified',
  PROFILE_COMPLETED: 'Business profile completed',
  PRODUCT_SEARCHED: 'Searched for products',
  PRODUCT_VIEWED: 'Viewed a product',
  PRODUCT_UPLOADED: 'Uploaded a product',
  PRODUCT_PUBLISHED: 'Product published',
  ENQUIRY_SUBMITTED: 'Submitted an enquiry',
  REQUIREMENT_POSTED: 'Posted a buying requirement',
  SUPPLIER_CONTACTED: 'Contacted a supplier',
  MESSAGE_SENT: 'Sent a business message',
  CALLBACK_REQUESTED: 'Requested a callback',
  REPEAT_VISIT: 'Repeat visit',
  MEMBERSHIP_VIEWED: 'Viewed membership plans',
  PLAN_SELECTED: 'Selected a membership plan',
  CHECKOUT_INITIATED: 'Started checkout',
  CHECKOUT_ABANDONED: 'Abandoned checkout',
  PAYMENT_FAILED: 'Payment failed',
  MEMBERSHIP_PURCHASED: 'Membership purchased',
  MEMBERSHIP_EXPIRING: 'Membership expiring soon',
  MEMBERSHIP_EXPIRED: 'Membership expired',
  INACTIVE_7_DAYS: 'Inactive for 7 days',
  INACTIVE_15_DAYS: 'Inactive for 15 days',
  INACTIVE_30_DAYS: 'Inactive for 30 days',
};

export interface CrmScoringRule {
  type: CrmActivityType;
  points: number;
  /** How many times the activity may score inside the rolling window. */
  windowCap: number;
  isEnabled: boolean;
}

const rule = (
  type: CrmActivityType,
  points: number,
  windowCap: number,
  isEnabled = true,
): CrmScoringRule => ({ type, points, windowCap, isEnabled });

/** Defaults from the business brief. Administrators override them in the CRM settings. */
export const DEFAULT_CRM_RULES: readonly CrmScoringRule[] = [
  rule('REGISTERED', 60, 1),
  rule('LOGIN', 5, 3),
  rule('PRODUCT_SEARCHED', 2, 5),
  rule('PRODUCT_VIEWED', 5, 5),
  rule('PRODUCT_UPLOADED', 20, 5),
  rule('PROFILE_COMPLETED', 15, 1),
  rule('MOBILE_VERIFIED', 10, 1),
  rule('EMAIL_VERIFIED', 5, 1),
  rule('ENQUIRY_SUBMITTED', 35, 3),
  rule('REQUIREMENT_POSTED', 35, 3),
  rule('SUPPLIER_CONTACTED', 25, 3),
  rule('MEMBERSHIP_VIEWED', 25, 1),
  rule('PLAN_SELECTED', 40, 1),
  rule('CHECKOUT_INITIATED', 60, 1),
  rule('CHECKOUT_ABANDONED', 45, 1),
  rule('PAYMENT_FAILED', 35, 1),
  rule('CALLBACK_REQUESTED', 60, 1),
  rule('MESSAGE_SENT', 20, 3),
  rule('REPEAT_VISIT', 15, 2),
  rule('INACTIVE_7_DAYS', -10, 1),
  rule('INACTIVE_15_DAYS', -20, 1),
  rule('INACTIVE_30_DAYS', -30, 1),
  // Recorded on the timeline and used for tags, but worth nothing by default.
  rule('PRODUCT_PUBLISHED', 0, 5),
  rule('MEMBERSHIP_PURCHASED', 0, 5),
  rule('MEMBERSHIP_EXPIRING', 0, 1),
  rule('MEMBERSHIP_EXPIRED', 0, 1),
];

export const CRM_SCORING_DEFAULTS = {
  /** Only activity in this many days counts towards the score. */
  windowDays: 30,
  /** A checkout still unpaid after this many minutes counts as abandoned. */
  checkoutAbandonedAfterMinutes: 60,
  /** Hours the first contact may take before it is overdue. */
  firstContactSlaHours: 4,
  /** Days before a plan ends that a renewal opportunity opens. */
  renewalWindowDays: 15,
  /** Temperature thresholds, as minimum scores. */
  thresholds: { superHot: 100, hot: 60, warm: 25 },
} as const;

export interface CrmScoringConfig {
  windowDays: number;
  checkoutAbandonedAfterMinutes: number;
  firstContactSlaHours: number;
  renewalWindowDays: number;
  thresholds: { superHot: number; hot: number; warm: number };
}

export type CrmTemperatureName = 'UNSCORED' | 'COLD' | 'WARM' | 'HOT' | 'SUPER_HOT';

/** Merges stored overrides over the defaults; unknown activity types are ignored. */
export function mergeRules(
  overrides: readonly Pick<CrmScoringRule, 'type' | 'points' | 'windowCap' | 'isEnabled'>[],
): Map<string, CrmScoringRule> {
  const rules = new Map<string, CrmScoringRule>(DEFAULT_CRM_RULES.map((r) => [r.type, { ...r }]));
  for (const override of overrides) {
    if (rules.has(override.type)) rules.set(override.type, { ...override });
  }
  return rules;
}

export function classifyTemperature(
  score: number,
  hasActivity: boolean,
  thresholds: CrmScoringConfig['thresholds'] = CRM_SCORING_DEFAULTS.thresholds,
): CrmTemperatureName {
  if (!hasActivity) return 'UNSCORED';
  if (score >= thresholds.superHot) return 'SUPER_HOT';
  if (score >= thresholds.hot) return 'HOT';
  if (score >= thresholds.warm) return 'WARM';
  return 'COLD';
}

export interface ScoreEntryLike {
  type: string;
  points: number;
  occurredAt: Date;
}

const DAY_MS = 24 * 3600 * 1000;

/** Sum of entries inside the rolling window, never below zero. */
export function scoreFromEntries(
  entries: readonly ScoreEntryLike[],
  now: Date,
  windowDays: number,
): number {
  const since = now.getTime() - windowDays * DAY_MS;
  let total = 0;
  for (const entry of entries) {
    const at = entry.occurredAt.getTime();
    if (at > since && at <= now.getTime()) total += entry.points;
  }
  return Math.max(0, total);
}

export interface AwardResult {
  points: number;
  reason: string;
}

/**
 * Points an activity earns right now. Repetitive activity is capped: once the rule's window cap
 * is used up the activity is still recorded, but scores 0 and the reason says why.
 */
export function awardPoints(
  type: string,
  entries: readonly ScoreEntryLike[],
  rules: ReadonlyMap<string, CrmScoringRule>,
  at: Date,
  windowDays: number,
): AwardResult {
  const label = CRM_ACTIVITY_LABELS[type as CrmActivityType] ?? type;
  const found = rules.get(type);
  if (!found || !found.isEnabled) return { points: 0, reason: `${label}: scoring is switched off` };
  const since = at.getTime() - windowDays * DAY_MS;
  const used = entries.filter(
    (entry) => entry.type === type && entry.points !== 0 && entry.occurredAt.getTime() > since,
  ).length;
  if (used >= found.windowCap) {
    return {
      points: 0,
      reason: `${label}: limit of ${found.windowCap} in ${windowDays} days reached`,
    };
  }
  const sign = found.points > 0 ? '+' : '';
  return { points: found.points, reason: `${label} (${sign}${found.points})` };
}

export type InactivityType = 'INACTIVE_7_DAYS' | 'INACTIVE_15_DAYS' | 'INACTIVE_30_DAYS';

const INACTIVITY_STEPS: readonly { type: InactivityType; days: number }[] = [
  { type: 'INACTIVE_7_DAYS', days: 7 },
  { type: 'INACTIVE_15_DAYS', days: 15 },
  { type: 'INACTIVE_30_DAYS', days: 30 },
];

/**
 * Inactivity deductions due now. Each applies once per quiet period: it is skipped when an entry
 * of the same type already exists after the customer's last real activity.
 */
export function dueInactivity(
  lastActivityAt: Date | null,
  now: Date,
  entries: readonly ScoreEntryLike[],
): InactivityType[] {
  if (!lastActivityAt) return [];
  const quietDays = (now.getTime() - lastActivityAt.getTime()) / DAY_MS;
  return INACTIVITY_STEPS.filter(
    (step) =>
      quietDays >= step.days &&
      !entries.some((entry) => entry.type === step.type && entry.occurredAt >= lastActivityAt),
  ).map((step) => step.type);
}

/* ───────────── intent tags ───────────── */

export const CRM_TAGS = [
  'NEW_REGISTRATION',
  'MEMBERSHIP_INTERESTED',
  'CHECKOUT_ABANDONED',
  'PAYMENT_FAILED',
  'ACTIVE_SELLER',
  'ACTIVE_BUYER',
  'CALLBACK_REQUESTED',
  'HIGH_ENGAGEMENT',
  'RENEWAL_OPPORTUNITY',
  'UPSELL_OPPORTUNITY',
  'INACTIVE_CUSTOMER',
] as const;
export type CrmTag = (typeof CRM_TAGS)[number];

export const CRM_TAG_LABELS: Record<CrmTag, string> = {
  NEW_REGISTRATION: 'New registration',
  MEMBERSHIP_INTERESTED: 'Membership interested',
  CHECKOUT_ABANDONED: 'Checkout abandoned',
  PAYMENT_FAILED: 'Payment failed',
  ACTIVE_SELLER: 'Active seller',
  ACTIVE_BUYER: 'Active buyer',
  CALLBACK_REQUESTED: 'Callback requested',
  HIGH_ENGAGEMENT: 'High engagement',
  RENEWAL_OPPORTUNITY: 'Renewal opportunity',
  UPSELL_OPPORTUNITY: 'Upselling opportunity',
  INACTIVE_CUSTOMER: 'Inactive customer',
};

export interface TagActivity {
  type: string;
  occurredAt: Date;
}

export interface TagFacts {
  now: Date;
  /** Activity inside the scoring window, any order. */
  activities: readonly TagActivity[];
  contacted: boolean;
  hasPaidPlan: boolean;
  /** End of the current paid term, when there is one. */
  planEndsAt: Date | null;
  openCallback: boolean;
  config: Pick<CrmScoringConfig, 'renewalWindowDays' | 'windowDays'>;
}

export interface TagResult {
  tag: CrmTag;
  reason: string;
}

const HIGH_VALUE = new Set([
  'PRODUCT_UPLOADED',
  'ENQUIRY_SUBMITTED',
  'REQUIREMENT_POSTED',
  'PLAN_SELECTED',
  'CHECKOUT_INITIATED',
  'CALLBACK_REQUESTED',
  'SUPPLIER_CONTACTED',
]);

const latest = (activities: readonly TagActivity[], type: string): Date | null => {
  let found: Date | null = null;
  for (const activity of activities) {
    if (activity.type === type && (!found || activity.occurredAt > found))
      found = activity.occurredAt;
  }
  return found;
};
const count = (activities: readonly TagActivity[], ...types: string[]) =>
  activities.filter((a) => types.includes(a.type)).length;

const dateText = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(date);

/**
 * Intent tags with the exact reason. Recomputed after every event: a tag whose condition no
 * longer holds is dropped by the caller (for example Checkout abandoned once the payment lands).
 */
export function deriveTags(facts: TagFacts): TagResult[] {
  const { activities, now } = facts;
  const out: TagResult[] = [];
  const purchasedAt = latest(activities, 'MEMBERSHIP_PURCHASED');
  const after = (type: string) => {
    const at = latest(activities, type);
    return at !== null && (!purchasedAt || at > purchasedAt) ? at : null;
  };

  if (!facts.contacted) {
    const at = latest(activities, 'REGISTERED');
    if (at)
      out.push({
        tag: 'NEW_REGISTRATION',
        reason: `Registered on ${dateText(at)}, not contacted yet`,
      });
  }

  const viewed = after('MEMBERSHIP_VIEWED');
  const selected = after('PLAN_SELECTED');
  if (selected || viewed) {
    out.push({
      tag: 'MEMBERSHIP_INTERESTED',
      reason: selected
        ? `Selected a membership plan on ${dateText(selected)}`
        : `Viewed membership plans on ${dateText(viewed as Date)}`,
    });
  }

  const abandoned = after('CHECKOUT_ABANDONED');
  if (abandoned) {
    out.push({
      tag: 'CHECKOUT_ABANDONED',
      reason: `Started checkout on ${dateText(abandoned)} and did not pay`,
    });
  }

  const failed = after('PAYMENT_FAILED');
  if (failed) {
    out.push({ tag: 'PAYMENT_FAILED', reason: `A payment failed on ${dateText(failed)}` });
  }

  const uploads = count(activities, 'PRODUCT_UPLOADED');
  if (uploads > 0 || latest(activities, 'PROFILE_COMPLETED')) {
    out.push({
      tag: 'ACTIVE_SELLER',
      reason:
        uploads > 0
          ? `Uploaded ${uploads} product${uploads === 1 ? '' : 's'} in the last ${facts.config.windowDays} days`
          : 'Completed the business profile',
    });
  }

  const requests = count(activities, 'ENQUIRY_SUBMITTED', 'REQUIREMENT_POSTED');
  if (requests > 0) {
    out.push({
      tag: 'ACTIVE_BUYER',
      reason: `Sent ${requests} enquir${requests === 1 ? 'y or requirement' : 'ies and requirements'} in the last ${facts.config.windowDays} days`,
    });
  }

  if (facts.openCallback) {
    out.push({ tag: 'CALLBACK_REQUESTED', reason: 'The customer asked for a call back' });
  }

  const dayAgo = now.getTime() - 24 * 3600 * 1000;
  const recentHigh = activities.filter(
    (a) => HIGH_VALUE.has(a.type) && a.occurredAt.getTime() > dayAgo,
  ).length;
  if (recentHigh >= 3) {
    out.push({
      tag: 'HIGH_ENGAGEMENT',
      reason: `${recentHigh} high-value actions in the last 24 hours`,
    });
  }

  if (facts.hasPaidPlan && facts.planEndsAt) {
    const daysLeft = Math.ceil((facts.planEndsAt.getTime() - now.getTime()) / DAY_MS);
    if (daysLeft >= 0 && daysLeft <= facts.config.renewalWindowDays) {
      out.push({
        tag: 'RENEWAL_OPPORTUNITY',
        reason: `Plan ends on ${dateText(facts.planEndsAt)} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)`,
      });
    }
  }

  if (facts.hasPaidPlan && (selected || viewed)) {
    out.push({
      tag: 'UPSELL_OPPORTUNITY',
      reason: 'Already on a paid plan and looking at membership plans again',
    });
  }

  const inactive =
    latest(activities, 'INACTIVE_30_DAYS') ??
    latest(activities, 'INACTIVE_15_DAYS') ??
    latest(activities, 'INACTIVE_7_DAYS');
  const resumed =
    inactive !== null &&
    activities.some((a) => !a.type.startsWith('INACTIVE_') && a.occurredAt > inactive);
  if (inactive && !resumed) {
    out.push({
      tag: 'INACTIVE_CUSTOMER',
      reason: 'Was active before and has gone quiet: a chance to re-engage',
    });
  }

  return out;
}

/** Whether a tag makes the customer a Hot Lead candidate regardless of score. */
export function hotReason(tags: readonly TagResult[]): string | null {
  const first = tags.find((t) => t.tag !== 'INACTIVE_CUSTOMER');
  return first ? first.reason : null;
}
