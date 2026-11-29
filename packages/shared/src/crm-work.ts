/**
 * Smart TeleCRM work rules (ADR-0029): what each call outcome does to a lead, and who gets the
 * next lead. Pure functions, shared by the API and the worker, and unit-tested.
 */

export const CRM_CALL_OUTCOMES = [
  'CONNECTED',
  'INTERESTED',
  'NOT_INTERESTED',
  'NO_ANSWER',
  'BUSY',
  'SWITCHED_OFF',
  'WRONG_NUMBER',
  'CALLBACK_REQUESTED',
  'FOLLOW_UP_REQUIRED',
  'PAYMENT_PENDING',
  'CONVERTED',
  'DO_NOT_CONTACT',
] as const;
export type CrmCallOutcomeName = (typeof CRM_CALL_OUTCOMES)[number];

export const CRM_CALL_OUTCOME_LABELS: Record<CrmCallOutcomeName, string> = {
  CONNECTED: 'Connected',
  INTERESTED: 'Interested',
  NOT_INTERESTED: 'Not interested',
  NO_ANSWER: 'No answer',
  BUSY: 'Busy',
  SWITCHED_OFF: 'Switched off',
  WRONG_NUMBER: 'Wrong number',
  CALLBACK_REQUESTED: 'Callback requested',
  FOLLOW_UP_REQUIRED: 'Follow-up required',
  PAYMENT_PENDING: 'Payment pending',
  CONVERTED: 'Converted',
  DO_NOT_CONTACT: 'Do not contact',
};

export type CrmLeadStatusName =
  | 'NEW'
  | 'CONTACTED'
  | 'INTERESTED'
  | 'FOLLOW_UP'
  | 'PAYMENT_PENDING'
  | 'CONVERTED'
  | 'LOST'
  | 'DO_NOT_CONTACT';

/** Outcomes where the telecaller actually spoke to the customer. */
const SPOKE = new Set<CrmCallOutcomeName>([
  'CONNECTED',
  'INTERESTED',
  'NOT_INTERESTED',
  'CALLBACK_REQUESTED',
  'FOLLOW_UP_REQUIRED',
  'PAYMENT_PENDING',
  'CONVERTED',
  'DO_NOT_CONTACT',
]);

/** Outcomes that need a date and time for the next call. */
export const OUTCOMES_NEEDING_FOLLOW_UP: readonly CrmCallOutcomeName[] = [
  'CALLBACK_REQUESTED',
  'FOLLOW_UP_REQUIRED',
];

export interface OutcomeEffect {
  /** First contact is complete (someone spoke to the customer). */
  contacted: boolean;
  /** New lead status, or null to leave it unchanged. */
  status: CrmLeadStatusName | null;
  /** Kind of follow-up to open when a next-call time is given. */
  followUpKind: 'FOLLOW_UP' | 'CALLBACK';
  /** Customer must not be called again: closes every open follow-up. */
  doNotContact: boolean;
}

const CLOSED = new Set<CrmLeadStatusName>(['CONVERTED', 'LOST', 'DO_NOT_CONTACT']);

/**
 * What a logged call changes. A closed lead (converted, lost, do not contact) keeps its status
 * unless the call itself closes it; an unanswered call never moves a lead forward.
 */
export function outcomeEffect(
  outcome: CrmCallOutcomeName,
  current: CrmLeadStatusName,
): OutcomeEffect {
  const base = {
    contacted: SPOKE.has(outcome),
    followUpKind: outcome === 'CALLBACK_REQUESTED' ? ('CALLBACK' as const) : ('FOLLOW_UP' as const),
    doNotContact: outcome === 'DO_NOT_CONTACT',
  };
  const keep = (status: CrmLeadStatusName | null) => ({
    ...base,
    status: CLOSED.has(current) && current !== 'DO_NOT_CONTACT' ? null : status,
  });
  switch (outcome) {
    case 'CONNECTED':
      return keep(current === 'NEW' ? 'CONTACTED' : null);
    case 'INTERESTED':
      return keep('INTERESTED');
    case 'NOT_INTERESTED':
      return keep('LOST');
    case 'CALLBACK_REQUESTED':
    case 'FOLLOW_UP_REQUIRED':
      return keep('FOLLOW_UP');
    case 'PAYMENT_PENDING':
      return keep('PAYMENT_PENDING');
    case 'CONVERTED':
      return keep('CONVERTED');
    case 'DO_NOT_CONTACT':
      return { ...base, status: 'DO_NOT_CONTACT' };
    default:
      // No answer, busy, switched off, wrong number: tried, not reached.
      return keep(null);
  }
}

/* ───────────── assignment ───────────── */

export interface AssignmentCandidate {
  userId: string;
  open: number;
  /** Time of the most recent assignment, for round robin. */
  lastAssignedAt: Date | null;
}

export type AssignmentMode = 'WORKLOAD' | 'ROUND_ROBIN';

/** Who gets the next lead. Workload mode picks the fewest open leads; round robin the longest wait. */
export function pickAssignee(
  candidates: readonly AssignmentCandidate[],
  mode: AssignmentMode,
): string | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    if (mode === 'WORKLOAD' && a.open !== b.open) return a.open - b.open;
    const at = a.lastAssignedAt?.getTime() ?? 0;
    const bt = b.lastAssignedAt?.getTime() ?? 0;
    if (at !== bt) return at - bt;
    return a.open - b.open || a.userId.localeCompare(b.userId);
  });
  return (sorted[0] as AssignmentCandidate).userId;
}
