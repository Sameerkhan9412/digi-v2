import { daysLeft, dueReminder, thresholdsCovered } from './billing-rules';

const DAY = 24 * 3600 * 1000;
const now = new Date('2026-11-12T01:30:00Z');

describe('expiry reminders', () => {
  it('rounds days left up', () => {
    expect(daysLeft(new Date(now.getTime() + 6.2 * DAY), now)).toBe(7);
    expect(daysLeft(new Date(now.getTime() + 15 * DAY), now)).toBe(15);
    expect(daysLeft(new Date(now.getTime() - DAY), now)).toBe(-1);
  });

  it('sends each reminder once, at 15, 7 and 1 days', () => {
    expect(dueReminder(20, [])).toBeNull();
    expect(dueReminder(15, [])).toBe(15);
    expect(dueReminder(12, [15])).toBeNull();
    expect(dueReminder(7, [15])).toBe(7);
    expect(dueReminder(1, [15, 7])).toBe(1);
    expect(dueReminder(1, [15, 7, 1])).toBeNull();
    expect(dueReminder(0, [])).toBeNull();
  });

  it('sends only the most urgent reminder after missed runs', () => {
    expect(dueReminder(5, [])).toBe(7);
    expect(thresholdsCovered(5)).toEqual([15, 7]);
    expect(dueReminder(1, [])).toBe(1);
    expect(thresholdsCovered(1)).toEqual([15, 7, 1]);
  });
});
