import { BILLING_RULES } from '@digimart/shared';

const DAY_MS = 24 * 3600 * 1000;

/** Whole days left until `endsAt`, rounded up (ends in 6.2 days → 7). */
export function daysLeft(endsAt: Date, now: Date): number {
  return Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS);
}

/**
 * Which reminder (15, 7 or 1 days before the end) is due, if any. Only the most urgent unsent
 * one is returned, so a job that missed a few days sends one email, not several. The caller
 * then records every threshold at or above `daysLeft` as sent.
 */
export function dueReminder(
  left: number,
  alreadySent: readonly number[],
  thresholds: readonly number[] = BILLING_RULES.REMINDER_DAYS,
): number | null {
  if (left <= 0) return null;
  const due = thresholds.filter((days) => left <= days && !alreadySent.includes(days));
  return due.length ? Math.min(...due) : null;
}

/** Thresholds to mark as sent once the reminder for `left` days went out. */
export function thresholdsCovered(
  left: number,
  thresholds: readonly number[] = BILLING_RULES.REMINDER_DAYS,
): number[] {
  return thresholds.filter((days) => left <= days);
}
