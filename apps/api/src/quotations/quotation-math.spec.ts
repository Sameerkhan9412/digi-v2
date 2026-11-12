import { computeQuotation, todayInIndia } from './quotation-math';

describe('computeQuotation', () => {
  it('computes line amounts, GST and total in paise', () => {
    const result = computeQuotation(
      [
        { name: 'Green Cardamom 8 mm', quantity: 50, unit: 'Kg', unitPrice: 2350 },
        { name: 'Packing', quantity: 1, unit: 'Lot', unitPrice: 499.99 },
      ],
      18,
    );
    expect(result.lines.map((l) => l.amount)).toEqual([117500, 499.99]);
    expect(result.subtotal).toBe(117999.99);
    expect(result.gstAmount).toBe(21240);
    expect(result.total).toBe(139239.99);
  });

  it('avoids floating-point drift', () => {
    const result = computeQuotation(
      [{ name: 'Mask', quantity: 3, unit: 'Piece', unitPrice: 0.1 }],
      5,
    );
    expect(result.subtotal).toBe(0.3);
    expect(result.total).toBe(0.32);
  });

  it('supports zero GST and fractional quantities', () => {
    const result = computeQuotation(
      [{ name: 'Rice', quantity: 2.5, unit: 'Tonne', unitPrice: 88000 }],
      0,
    );
    expect(result).toMatchObject({ subtotal: 220000, gstAmount: 0, total: 220000 });
  });
});

describe('todayInIndia', () => {
  it('rolls over at midnight IST, not UTC', () => {
    expect(todayInIndia(new Date('2026-11-09T18:29:00Z'))).toBe('2026-11-09');
    expect(todayInIndia(new Date('2026-11-09T18:31:00Z'))).toBe('2026-11-10');
  });
});
