import { describe, expect, it } from 'vitest';
import {
  awardPoints,
  classifyTemperature,
  deriveTags,
  dueInactivity,
  mergeRules,
  scoreFromEntries,
} from './crm';

const NOW = new Date('2026-12-01T10:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 3600 * 1000);
const rules = mergeRules([]);

describe('classifyTemperature', () => {
  it('uses the brief thresholds', () => {
    expect(classifyTemperature(120, true)).toBe('SUPER_HOT');
    expect(classifyTemperature(100, true)).toBe('SUPER_HOT');
    expect(classifyTemperature(99, true)).toBe('HOT');
    expect(classifyTemperature(60, true)).toBe('HOT');
    expect(classifyTemperature(59, true)).toBe('WARM');
    expect(classifyTemperature(25, true)).toBe('WARM');
    expect(classifyTemperature(24, true)).toBe('COLD');
    expect(classifyTemperature(0, true)).toBe('COLD');
  });
  it('is unscored without any activity', () => {
    expect(classifyTemperature(0, false)).toBe('UNSCORED');
  });
});

describe('awardPoints', () => {
  it('gives a new registration 60 points', () => {
    expect(awardPoints('REGISTERED', [], rules, NOW, 30).points).toBe(60);
  });
  it('stops scoring a repeated activity once its cap is used', () => {
    const entries = [1, 2, 3].map((d) => ({ type: 'LOGIN', points: 5, occurredAt: daysAgo(d) }));
    const result = awardPoints('LOGIN', entries, rules, NOW, 30);
    expect(result.points).toBe(0);
    expect(result.reason).toContain('limit');
  });
  it('lets old entries fall out of the window', () => {
    const entries = [{ type: 'REGISTERED', points: 60, occurredAt: daysAgo(40) }];
    expect(awardPoints('REGISTERED', entries, rules, NOW, 30).points).toBe(60);
  });
  it('honours administrator overrides and switched-off rules', () => {
    const custom = mergeRules([
      { type: 'LOGIN', points: 9, windowCap: 1, isEnabled: true },
      { type: 'PRODUCT_VIEWED', points: 5, windowCap: 5, isEnabled: false },
    ]);
    expect(awardPoints('LOGIN', [], custom, NOW, 30).points).toBe(9);
    expect(awardPoints('PRODUCT_VIEWED', [], custom, NOW, 30).points).toBe(0);
  });
  it('scores unknown activity as zero', () => {
    expect(awardPoints('SOMETHING_ELSE', [], rules, NOW, 30).points).toBe(0);
  });
});

describe('scoreFromEntries', () => {
  it('matches the brief example timeline (180 points)', () => {
    const entries = [
      { type: 'REGISTERED', points: 60, occurredAt: daysAgo(0.1) },
      { type: 'PROFILE_COMPLETED', points: 15, occurredAt: daysAgo(0.09) },
      { type: 'PRODUCT_UPLOADED', points: 20, occurredAt: daysAgo(0.08) },
      { type: 'MEMBERSHIP_VIEWED', points: 25, occurredAt: daysAgo(0.07) },
      { type: 'CHECKOUT_INITIATED', points: 60, occurredAt: daysAgo(0.06) },
    ];
    const score = scoreFromEntries(entries, NOW, 30);
    expect(score).toBe(180);
    expect(classifyTemperature(score, true)).toBe('SUPER_HOT');
  });
  it('ignores entries outside the window and never goes below zero', () => {
    expect(
      scoreFromEntries([{ type: 'REGISTERED', points: 60, occurredAt: daysAgo(31) }], NOW, 30),
    ).toBe(0);
    expect(
      scoreFromEntries([{ type: 'INACTIVE_7_DAYS', points: -10, occurredAt: daysAgo(1) }], NOW, 30),
    ).toBe(0);
  });
});

describe('dueInactivity', () => {
  it('applies each deduction once per quiet period', () => {
    expect(dueInactivity(daysAgo(8), NOW, [])).toEqual(['INACTIVE_7_DAYS']);
    expect(dueInactivity(daysAgo(16), NOW, [])).toEqual(['INACTIVE_7_DAYS', 'INACTIVE_15_DAYS']);
    const applied = [{ type: 'INACTIVE_7_DAYS', points: -10, occurredAt: daysAgo(1) }];
    expect(dueInactivity(daysAgo(8), NOW, applied)).toEqual([]);
  });
  it('starts again after the customer is active', () => {
    const old = [{ type: 'INACTIVE_7_DAYS', points: -10, occurredAt: daysAgo(20) }];
    expect(dueInactivity(daysAgo(8), NOW, old)).toEqual(['INACTIVE_7_DAYS']);
  });
  it('does nothing for a customer with no activity', () => {
    expect(dueInactivity(null, NOW, [])).toEqual([]);
  });
});

describe('deriveTags', () => {
  const base = {
    now: NOW,
    contacted: false,
    hasPaidPlan: false,
    planEndsAt: null as Date | null,
    openCallback: false,
    config: { renewalWindowDays: 15, windowDays: 30 },
  };
  const at = (type: string, d = 0.1) => ({ type, occurredAt: daysAgo(d) });
  const tags = (facts: Partial<typeof base> & { activities: ReturnType<typeof at>[] }) =>
    deriveTags({ ...base, ...facts }).map((t) => t.tag);

  it('tags an uncontacted registration', () => {
    expect(tags({ activities: [at('REGISTERED')] })).toContain('NEW_REGISTRATION');
    expect(tags({ activities: [at('REGISTERED')], contacted: true })).not.toContain(
      'NEW_REGISTRATION',
    );
  });
  it('tags membership interest, and drops abandoned checkout and failures after a purchase', () => {
    const open = [at('MEMBERSHIP_VIEWED', 2), at('CHECKOUT_ABANDONED', 1), at('PAYMENT_FAILED', 1)];
    expect(tags({ activities: open })).toEqual(
      expect.arrayContaining(['MEMBERSHIP_INTERESTED', 'CHECKOUT_ABANDONED', 'PAYMENT_FAILED']),
    );
    const paid = tags({ activities: [...open, at('MEMBERSHIP_PURCHASED', 0.5)] });
    expect(paid).not.toContain('CHECKOUT_ABANDONED');
    expect(paid).not.toContain('PAYMENT_FAILED');
    expect(paid).not.toContain('MEMBERSHIP_INTERESTED');
  });
  it('flags high engagement after several high-value actions in a day', () => {
    const activities = [at('PRODUCT_UPLOADED'), at('ENQUIRY_SUBMITTED'), at('PLAN_SELECTED')];
    expect(tags({ activities })).toContain('HIGH_ENGAGEMENT');
  });
  it('opens a renewal opportunity inside the renewal window only', () => {
    const soon = new Date(NOW.getTime() + 5 * 24 * 3600 * 1000);
    const later = new Date(NOW.getTime() + 60 * 24 * 3600 * 1000);
    expect(tags({ activities: [], hasPaidPlan: true, planEndsAt: soon })).toContain(
      'RENEWAL_OPPORTUNITY',
    );
    expect(tags({ activities: [], hasPaidPlan: true, planEndsAt: later })).not.toContain(
      'RENEWAL_OPPORTUNITY',
    );
  });
  it('shows the reason for each tag', () => {
    const [first] = deriveTags({ ...base, activities: [at('REGISTERED')] });
    expect(first?.reason).toMatch(/Registered on/);
  });
  it('clears the inactive tag once the customer is active again', () => {
    const quiet = [at('PRODUCT_UPLOADED', 20), at('INACTIVE_15_DAYS', 5)];
    expect(tags({ activities: quiet })).toContain('INACTIVE_CUSTOMER');
    expect(tags({ activities: [...quiet, at('LOGIN', 1)] })).not.toContain('INACTIVE_CUSTOMER');
  });
});
