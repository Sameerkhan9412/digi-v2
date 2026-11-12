import { describe, expect, it } from 'vitest';
import {
  addMonths,
  creditInstalments,
  documentNumber,
  dueInstalments,
  financialYear,
  formatPaise,
  gstBreakdown,
  gstStateCode,
  PlanChangeError,
  placeOfSupply,
  quotePlan,
  rupeesInWords,
  unusedValuePaise,
} from './billing';

const DAY = 24 * 3600 * 1000;
const silver = { code: 'silver', name: 'Silver', pricePaise: 1_199_900, durationDays: 365 };
const gold = { code: 'gold', name: 'Gold', pricePaise: 2_499_900, durationDays: 365 };
const now = new Date('2026-11-12T06:00:00Z');

describe('gstBreakdown', () => {
  it('splits 18% into CGST + SGST within a state and IGST across states', () => {
    expect(gstBreakdown(1_199_900, true)).toEqual({
      taxablePaise: 1_199_900,
      cgstPaise: 107_991,
      sgstPaise: 107_991,
      igstPaise: 0,
      gstPaise: 215_982,
      totalPaise: 1_415_882,
    });
    expect(gstBreakdown(1_199_900, false)).toMatchObject({
      igstPaise: 215_982,
      totalPaise: 1_415_882,
    });
  });

  it('rounds each component half-up to the paisa', () => {
    // 9% of 1,001 paise = 90.09 → 90; 18% = 180.18 → 180
    expect(gstBreakdown(1001, true)).toMatchObject({ cgstPaise: 90, sgstPaise: 90 });
    // 9% of 1,050 = 94.5 → 95 (half-up)
    expect(gstBreakdown(1050, true).cgstPaise).toBe(95);
    expect(() => gstBreakdown(-1, true)).toThrow(RangeError);
    expect(() => gstBreakdown(1.5, true)).toThrow(RangeError);
  });
});

describe('quotePlan', () => {
  it('starts a new term today when there is no paid plan', () => {
    const quote = quotePlan(silver, null, now, false);
    expect(quote).toMatchObject({ action: 'new', adjustmentPaise: 0, taxablePaise: 1_199_900 });
    expect(quote.endsAt.getTime() - quote.startsAt.getTime()).toBe(365 * DAY);
  });

  it('renews the same plan from the end of the current term', () => {
    const endsAt = new Date(now.getTime() + 10 * DAY);
    const quote = quotePlan(
      silver,
      { plan: silver, startsAt: new Date(endsAt.getTime() - 365 * DAY), endsAt },
      now,
      true,
    );
    expect(quote.action).toBe('renew');
    expect(quote.startsAt).toEqual(endsAt);
    expect(quote.adjustmentPaise).toBe(0);
  });

  it('credits unused days on an upgrade', () => {
    const startsAt = new Date(now.getTime() - 165 * DAY);
    const current = { plan: silver, startsAt, endsAt: new Date(startsAt.getTime() + 365 * DAY) };
    const quote = quotePlan(gold, current, now, false);
    // 200 unused days of 365 at ₹11,999 = ₹6,574.79
    expect(quote).toMatchObject({ action: 'upgrade', unusedDays: 200, adjustmentPaise: 657_479 });
    expect(quote.taxablePaise).toBe(2_499_900 - 657_479);
    expect(quote.startsAt).toEqual(now);
  });

  it('refuses downgrades during a term and the free plan', () => {
    const current = { plan: gold, startsAt: now, endsAt: new Date(now.getTime() + 100 * DAY) };
    expect(() => quotePlan(silver, current, now, false)).toThrow(PlanChangeError);
    expect(() => quotePlan({ ...silver, code: 'free', pricePaise: 0 }, null, now, false)).toThrow(
      PlanChangeError,
    );
    // After the term ended, a smaller plan is a fresh purchase.
    const ended = { plan: gold, startsAt: new Date(0), endsAt: new Date(now.getTime() - DAY) };
    expect(quotePlan(silver, ended, now, false).action).toBe('new');
  });
});

describe('unusedValuePaise', () => {
  it('never exceeds the price and is zero after the end', () => {
    const term = { startsAt: now, endsAt: new Date(now.getTime() + 365 * DAY) };
    expect(unusedValuePaise(1_199_900, term, new Date(now.getTime() - 5 * DAY))).toBe(1_199_900);
    expect(unusedValuePaise(1_199_900, term, new Date(now.getTime() + 400 * DAY))).toBe(0);
  });
});

describe('invoice helpers', () => {
  it('uses the Indian financial year in IST', () => {
    expect(financialYear(new Date('2026-11-12T00:00:00Z'))).toBe('2026-27');
    expect(financialYear(new Date('2027-03-31T18:30:00Z'))).toBe('2027-28'); // 00:00 IST, 1 April
    expect(financialYear(new Date('2027-03-31T18:29:00Z'))).toBe('2026-27');
    expect(documentNumber('DM', '2026-27', 42)).toBe('DM/2026-27/00042');
  });

  it('writes amounts in Indian words and figures', () => {
    expect(rupeesInWords(1_415_882)).toBe(
      'Rupees Fourteen Thousand One Hundred Fifty Eight and Eighty Two Paise Only',
    );
    expect(rupeesInWords(5_899_882)).toBe(
      'Rupees Fifty Eight Thousand Nine Hundred Ninety Eight and Eighty Two Paise Only',
    );
    expect(rupeesInWords(123_456_700)).toBe(
      'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only',
    );
    expect(formatPaise(1_415_882)).toBe('14,158.82');
  });

  it('finds the place of supply from the GSTIN, then the state name', () => {
    expect(gstStateCode({ gstin: '32ABCDE1234F1Z5', state: 'Gujarat' })).toBe('32');
    expect(gstStateCode({ state: 'Tamil Nadu' })).toBe('33');
    expect(gstStateCode({ state: 'NCT of Delhi' })).toBe('07');
    expect(gstStateCode({ state: 'Atlantis' })).toBeNull();
    expect(placeOfSupply('29')).toBe('29-Karnataka');
  });
});

describe('monthly plan credits', () => {
  it('adds calendar months, clamping to the last day', () => {
    expect(addMonths(new Date('2027-01-31T06:00:00Z'), 1).toISOString()).toBe(
      '2027-02-28T06:00:00.000Z',
    );
    expect(addMonths(new Date('2028-01-31T06:00:00Z'), 1).toISOString()).toBe(
      '2028-02-29T06:00:00.000Z',
    );
    expect(addMonths(new Date('2026-11-12T06:00:00Z'), 12).toISOString()).toBe(
      '2027-11-12T06:00:00.000Z',
    );
  });

  it('splits a year of credits into 12 instalments, remainder first', () => {
    expect(creditInstalments(300, 365)).toEqual(Array(12).fill(25));
    expect(creditInstalments(2400, 365)).toEqual(Array(12).fill(200));
    const odd = creditInstalments(100, 365);
    expect(odd.slice(0, 5)).toEqual([9, 9, 9, 9, 8]);
    expect(odd.reduce((a: number, b: number) => a + b, 0)).toBe(100);
    expect(creditInstalments(10, 30)).toEqual([10]);
  });

  it('knows which instalments are due and never repeats one', () => {
    const start = new Date('2026-11-12T06:00:00Z');
    const end = new Date('2027-11-12T06:00:00Z');
    expect(dueInstalments(start, end, 365, [], start)).toEqual([1]);
    expect(dueInstalments(start, end, 365, [1], new Date('2026-12-11T06:00:00Z'))).toEqual([]);
    expect(dueInstalments(start, end, 365, [1], new Date('2026-12-12T06:00:00Z'))).toEqual([2]);
    // A missed month is caught up, without repeating granted ones.
    expect(dueInstalments(start, end, 365, [1], new Date('2027-02-20T00:00:00Z'))).toEqual([
      2, 3, 4,
    ]);
    expect(dueInstalments(start, end, 365, [0], new Date('2027-06-01T00:00:00Z'))).toEqual([]);
    expect(dueInstalments(start, end, 365, [], new Date('2026-11-01T00:00:00Z'))).toEqual([]);
    expect(dueInstalments(start, end, 365, [], new Date('2030-01-01T00:00:00Z'))).toHaveLength(12);
  });
});
