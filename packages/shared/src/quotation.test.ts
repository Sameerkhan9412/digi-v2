import { describe, expect, it } from 'vitest';
import { computeQuotation, dateInIndia, todayInIndia } from './quotation';

describe('quotation helpers', () => {
  it('computes totals in paise', () => {
    const quote = computeQuotation(
      [{ name: 'Cardamom', quantity: 50, unit: 'Kg', unitPrice: 2350 }],
      5,
    );
    expect(quote).toMatchObject({ subtotal: 117500, gstAmount: 5875, total: 123375 });
  });

  it('uses Indian calendar days', () => {
    const lateEvening = new Date('2026-11-09T20:00:00Z'); // 10 Nov, 01:30 IST
    expect(todayInIndia(lateEvening)).toBe('2026-11-10');
    expect(dateInIndia(15, lateEvening)).toBe('2026-11-25');
  });
});
