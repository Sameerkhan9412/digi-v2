import { describe, expect, it } from 'vitest';
import {
  formatMoney,
  formatPriceRangeIn,
  isCurrency,
  parseRates,
  pickLocale,
  REFERENCE_RATES,
} from './currency';

describe('rates', () => {
  it('overrides known currencies and ignores everything else', () => {
    const rates = parseRates('{"USD":0.02,"XXX":5,"EUR":-1,"INR":9,"GBP":"x"}');
    expect(rates.USD).toBe(0.02);
    expect(rates.EUR).toBe(REFERENCE_RATES.EUR);
    expect(rates.INR).toBe(1);
    expect(rates.GBP).toBe(REFERENCE_RATES.GBP);
  });

  it('survives bad or missing config', () => {
    expect(parseRates('not json')).toEqual(REFERENCE_RATES);
    expect(parseRates(undefined)).toEqual(REFERENCE_RATES);
    expect(parseRates('[1,2]')).toEqual(REFERENCE_RATES);
  });

  it('recognises supported currencies', () => {
    expect(isCurrency('USD')).toBe(true);
    expect(isCurrency('JPY')).toBe(false);
  });
});

describe('formatMoney', () => {
  const rates = { ...REFERENCE_RATES, USD: 0.01, AED: 0.05 };
  it('keeps Indian grouping for rupees', () => {
    expect(formatMoney(1250000, 'INR', rates)).toBe('₹12,50,000');
  });
  it('shows cents on small foreign amounts and none on large ones', () => {
    expect(formatMoney(95, 'USD', rates)).toBe('$0.95');
    expect(formatMoney(1_000_000, 'USD', rates)).toBe('$10,000');
  });
});

describe('formatPriceRangeIn', () => {
  it('formats a range with its unit', () => {
    expect(formatPriceRangeIn(100, 200, 'Kg', 'USD', { ...REFERENCE_RATES, USD: 0.01 })).toBe(
      '$1.00 – $2.00 / Kg',
    );
  });
  it('is null when no price is set', () => {
    expect(formatPriceRangeIn(null, null, 'Kg', 'USD', REFERENCE_RATES)).toBeNull();
  });
});

describe('pickLocale', () => {
  it('takes the first supported language', () => {
    expect(pickLocale('fr,hi-IN;q=0.9,en;q=0.8')).toBe('hi');
    expect(pickLocale('en-GB')).toBe('en');
    expect(pickLocale('de')).toBe('en');
    expect(pickLocale(null)).toBe('en');
  });
});
