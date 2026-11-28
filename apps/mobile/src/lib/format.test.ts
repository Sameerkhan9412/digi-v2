import { describe, expect, it } from 'vitest';
import { formatPrice, timeAgo } from './format';

describe('formatPrice', () => {
  it('asks for a price when none is set', () => {
    expect(formatPrice({})).toBe('Ask for price');
  });
  it('formats a range in Indian grouping', () => {
    expect(formatPrice({ priceMin: 120000, priceMax: 150000, priceUnit: 'piece' })).toBe(
      '₹1,20,000 – ₹1,50,000 / piece',
    );
  });
  it('shows a single price once', () => {
    expect(formatPrice({ priceMin: 500, priceMax: 500 })).toBe('₹500');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-11-29T12:00:00Z').getTime();
  it('uses short units', () => {
    expect(timeAgo('2026-11-29T11:59:30Z', now)).toBe('just now');
    expect(timeAgo('2026-11-29T11:30:00Z', now)).toBe('30 min ago');
    expect(timeAgo('2026-11-29T09:00:00Z', now)).toBe('3 h ago');
    expect(timeAgo('2026-11-27T12:00:00Z', now)).toBe('2 d ago');
  });
});
