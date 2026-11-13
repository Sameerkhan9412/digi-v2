/**
 * Display currencies (ADR-0023). Prices are stored, quoted, invoiced and paid in INR. Other
 * currencies are an indicative conversion shown to overseas buyers, never a price anyone is
 * charged. Rates are a reference table, overridable by deployment config; there is no live feed.
 */
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DEFAULT_CURRENCY: Currency = 'INR';

export const isCurrency = (value: unknown): value is Currency =>
  typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);

/** Units of foreign currency per 1 INR. */
export type FxRates = Record<Currency, number>;

/** Reference rates (November 2026). Indicative only; deployments override with `FX_RATES`. */
export const REFERENCE_RATES: FxRates = {
  INR: 1,
  USD: 0.0114,
  EUR: 0.0098,
  GBP: 0.0086,
  AED: 0.0419,
};

/**
 * Reads an override such as `{"USD":0.0115,"EUR":0.0097}`. Unknown currencies and unusable
 * numbers are ignored, so a bad value can never break pricing; INR is always 1.
 */
export function parseRates(json: string | undefined | null): FxRates {
  const rates: FxRates = { ...REFERENCE_RATES };
  if (!json) return rates;
  try {
    const data: unknown = JSON.parse(json);
    if (data && typeof data === 'object') {
      for (const [code, value] of Object.entries(data)) {
        if (isCurrency(code) && code !== 'INR' && typeof value === 'number' && value > 0) {
          rates[code] = value;
        }
      }
    }
  } catch {
    /* keep the reference rates */
  }
  return rates;
}

export function convertFromInr(amountInr: number, currency: Currency, rates: FxRates): number {
  return amountInr * rates[currency];
}

const MONEY_LOCALE: Record<Currency, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'en-IE',
  GBP: 'en-GB',
  AED: 'en-AE',
};

/**
 * Formats an INR amount in `currency`. INR keeps Indian digit grouping and no decimals unless
 * needed; foreign amounts under 100 keep two decimals so small unit prices stay meaningful.
 */
export function formatMoney(amountInr: number, currency: Currency, rates: FxRates): string {
  const value = convertFromInr(amountInr, currency, rates);
  const small = currency !== 'INR' && Math.abs(value) < 100;
  return new Intl.NumberFormat(MONEY_LOCALE[currency], {
    style: 'currency',
    currency,
    maximumFractionDigits: small ? 2 : currency === 'INR' ? 2 : 0,
    minimumFractionDigits: small ? 2 : 0,
  }).format(value);
}

/** "$1.14 – $1.32 / Kg", like `formatPriceRange` but in `currency`. Null: ask for price. */
export function formatPriceRangeIn(
  min: number | null | undefined,
  max: number | null | undefined,
  unit: string | null | undefined,
  currency: Currency,
  rates: FxRates,
): string | null {
  const suffix = unit ? ` / ${unit}` : '';
  const low = min ?? max;
  if (low == null) return null;
  if (min != null && max != null && max > min) {
    return `${formatMoney(min, currency, rates)} – ${formatMoney(max, currency, rates)}${suffix}`;
  }
  return `${formatMoney(low, currency, rates)}${suffix}`;
}

/* ───────────── languages ───────────── */

export const LOCALES = ['en', 'hi'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', hi: 'हिन्दी' };

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

/** First supported language in an `Accept-Language` header ("hi-IN,hi;q=0.9,en;q=0.8"). */
export function pickLocale(acceptLanguage: string | null | undefined): Locale {
  for (const part of (acceptLanguage ?? '').split(',')) {
    const tag = part.split(';')[0]?.trim().toLowerCase().split('-')[0];
    if (isLocale(tag)) return tag;
  }
  return DEFAULT_LOCALE;
}
