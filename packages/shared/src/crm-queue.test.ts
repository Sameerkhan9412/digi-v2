import { describe, expect, it } from 'vitest';
import { callPriority, type QueueLead } from './crm-queue';

const NOW = new Date('2026-12-02T10:00:00Z');
const hours = (h: number) => new Date(NOW.getTime() + h * 3600 * 1000);
const lead = (patch: Partial<QueueLead>): QueueLead => ({
  temperature: 'COLD',
  status: 'NEW',
  doNotContact: false,
  firstContactAt: new Date('2026-12-01T00:00:00Z'),
  tags: [],
  followUps: [],
  ...patch,
});
const rank = (patch: Partial<QueueLead>) => callPriority(lead(patch), NOW)?.rank;

describe('callPriority', () => {
  it('follows the brief order', () => {
    expect(rank({ followUps: [{ kind: 'CALLBACK', dueAt: hours(-2) }] })).toBe(1);
    expect(rank({ firstContactAt: null, tags: ['NEW_REGISTRATION'] })).toBe(2);
    expect(rank({ followUps: [{ kind: 'CALLBACK', dueAt: hours(1) }] })).toBe(3);
    expect(rank({ tags: ['CHECKOUT_ABANDONED'] })).toBe(4);
    expect(rank({ tags: ['PAYMENT_FAILED'] })).toBe(5);
    expect(rank({ temperature: 'SUPER_HOT' })).toBe(6);
    expect(rank({ temperature: 'HOT' })).toBe(7);
    expect(rank({ followUps: [{ kind: 'FOLLOW_UP', dueAt: hours(-1) }] })).toBe(8);
    expect(rank({ temperature: 'WARM' })).toBe(9);
    expect(rank({ temperature: 'COLD' })).toBe(10);
    expect(rank({ temperature: 'UNSCORED' })).toBe(10);
  });
  it('puts an overdue callback ahead of everything else', () => {
    const entry = callPriority(
      lead({
        temperature: 'SUPER_HOT',
        tags: ['CHECKOUT_ABANDONED'],
        followUps: [{ kind: 'CALLBACK', dueAt: hours(-5) }],
      }),
      NOW,
    );
    expect(entry?.rank).toBe(1);
    expect(entry?.reason).toMatch(/overdue/);
  });
  it('leaves out closed and do-not-contact leads', () => {
    expect(callPriority(lead({ status: 'CONVERTED', temperature: 'SUPER_HOT' }), NOW)).toBeNull();
    expect(callPriority(lead({ status: 'LOST' }), NOW)).toBeNull();
    expect(callPriority(lead({ doNotContact: true, temperature: 'HOT' }), NOW)).toBeNull();
  });
  it('does not call a future follow-up early', () => {
    expect(rank({ followUps: [{ kind: 'FOLLOW_UP', dueAt: hours(5) }] })).toBe(10);
  });
});
