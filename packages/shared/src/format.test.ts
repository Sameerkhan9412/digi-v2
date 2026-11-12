import { describe, expect, it } from 'vitest';
import { errorCodeForStatus, ERROR_CODES } from './api';
import { formatINR, formatPriceRange, slugify } from './format';

describe('formatINR', () => {
  it('uses Indian digit grouping', () => {
    expect(formatINR(1250000)).toBe('₹12,50,000');
    expect(formatINR(999)).toBe('₹999');
  });

  it('can show paise', () => {
    expect(formatINR(1234.5, { paise: true })).toBe('₹1,234.50');
  });
});

describe('formatPriceRange', () => {
  it('formats a range with unit', () => {
    expect(formatPriceRange(500, 1200, 'Piece')).toBe('₹500 – ₹1,200 / Piece');
  });

  it('collapses equal or one-sided prices', () => {
    expect(formatPriceRange(500, 500, 'Kg')).toBe('₹500 / Kg');
    expect(formatPriceRange(null, 800)).toBe('₹800');
  });

  it('returns null when there is no price ("Ask for price")', () => {
    expect(formatPriceRange(null, undefined, 'Piece')).toBeNull();
  });
});

describe('errorCodeForStatus', () => {
  it('maps common statuses to stable codes', () => {
    expect(errorCodeForStatus(404)).toBe(ERROR_CODES.NOT_FOUND);
    expect(errorCodeForStatus(429)).toBe(ERROR_CODES.RATE_LIMITED);
    expect(errorCodeForStatus(502)).toBe(ERROR_CODES.INTERNAL_ERROR);
    expect(errorCodeForStatus(418)).toBe(ERROR_CODES.BAD_REQUEST);
  });
});

describe('slugify', () => {
  it('builds lowercase hyphenated ASCII slugs', () => {
    expect(slugify('Basmati Rice (1121) – Premium')).toBe('basmati-rice-1121-premium');
    expect(slugify('  Nuts & Bolts  ')).toBe('nuts-and-bolts');
    expect(slugify('Café Crème')).toBe('cafe-creme');
  });

  it('truncates without a trailing hyphen', () => {
    expect(slugify('alpha beta gamma', 10)).toBe('alpha-beta');
    expect(slugify('alpha beta gamma', 11)).toBe('alpha-beta');
  });

  it('returns an empty string when nothing is left', () => {
    expect(slugify('—!!—')).toBe('');
  });
});
