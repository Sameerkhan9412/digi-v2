import {
  type Currency,
  DEFAULT_CURRENCY,
  formatPriceRangeIn,
  isCurrency,
  parseRates,
} from '@digimart/shared';
import { cookies } from 'next/headers';
import { CURRENCY_COOKIE } from '@/i18n/config';

/** The visitor's display currency (ADR-0023). Server components and route handlers only. */
export async function getDisplayCurrency(): Promise<Currency> {
  const saved = (await cookies()).get(CURRENCY_COOKIE)?.value;
  return isCurrency(saved) ? saved : DEFAULT_CURRENCY;
}

interface PriceItem {
  priceMin: number | null;
  priceMax: number | null;
  priceUnit: string | null;
}

/**
 * Formats the visitor's converted price, or null when they browse in INR (the stored price is
 * then shown as it is) or the item has no price. Always indicative: checkout and invoices
 * stay in INR.
 */
export async function getConvertedPrice(): Promise<{
  currency: Currency;
  of: (item: PriceItem) => string | null;
}> {
  const currency = await getDisplayCurrency();
  const rates = parseRates(process.env.FX_RATES);
  return {
    currency,
    of: (item) =>
      currency === DEFAULT_CURRENCY
        ? null
        : formatPriceRangeIn(item.priceMin, item.priceMax, item.priceUnit, currency, rates),
  };
}
