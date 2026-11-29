/**
 * Call First queue (ADR-0028): the order telecallers should work leads in, and why. Pure, so the
 * API and the tests share one definition. The brief's default order is:
 * 1 overdue callbacks, 2 new registrations not yet contacted, 3 callbacks due now, 4 checkout
 * abandoned, 5 payment failed, 6 Super Hot, 7 Hot, 8 scheduled follow-ups, 9 Warm, 10 Cold.
 */

export interface QueueFollowUp {
  kind: 'FIRST_CONTACT' | 'FOLLOW_UP' | 'CALLBACK';
  dueAt: Date;
}

export interface QueueLead {
  temperature: 'UNSCORED' | 'COLD' | 'WARM' | 'HOT' | 'SUPER_HOT';
  status: string;
  doNotContact: boolean;
  firstContactAt: Date | null;
  tags: readonly string[];
  /** Open follow-ups only. */
  followUps: readonly QueueFollowUp[];
}

export interface QueueEntry {
  /** 1 (call now) to 10 (when there is time). */
  rank: number;
  reason: string;
}

const CLOSED = new Set(['CONVERTED', 'LOST', 'DO_NOT_CONTACT']);

/** The lead's place in the queue, or null when it must not be called (closed or do-not-contact). */
export function callPriority(lead: QueueLead, now: Date): QueueEntry | null {
  if (lead.doNotContact || CLOSED.has(lead.status)) return null;
  const callbacks = lead.followUps.filter((f) => f.kind === 'CALLBACK');
  const overdueCallback = callbacks.find((f) => f.dueAt < now);
  if (overdueCallback)
    return { rank: 1, reason: 'Customer asked for a call back and it is overdue' };
  if (!lead.firstContactAt && lead.tags.includes('NEW_REGISTRATION')) {
    return { rank: 2, reason: 'New registration, not contacted yet' };
  }
  if (callbacks.length > 0) return { rank: 3, reason: 'Customer asked for a call back' };
  if (lead.tags.includes('CHECKOUT_ABANDONED')) {
    return { rank: 4, reason: 'Started checkout and did not pay' };
  }
  if (lead.tags.includes('PAYMENT_FAILED')) return { rank: 5, reason: 'A payment failed' };
  if (lead.temperature === 'SUPER_HOT') return { rank: 6, reason: 'Super Hot Lead' };
  if (lead.temperature === 'HOT') return { rank: 7, reason: 'Hot Lead' };
  const scheduled = lead.followUps.find((f) => f.dueAt <= now);
  if (scheduled) return { rank: 8, reason: 'A scheduled follow-up is due' };
  if (lead.temperature === 'WARM') return { rank: 9, reason: 'Warm Lead' };
  return { rank: 10, reason: 'Cold or unscored lead' };
}
