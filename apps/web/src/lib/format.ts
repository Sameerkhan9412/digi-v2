import {
  BUSINESS_TYPE_LABELS,
  type BusinessType,
  formatINR,
  formatPriceRange,
} from '@digimart/shared';

export function priceText(item: {
  priceMin: number | null;
  priceMax: number | null;
  priceUnit: string | null;
}): string | null {
  return formatPriceRange(item.priceMin, item.priceMax, item.priceUnit);
}

export function moqText(item: { moq: number | null; moqUnit: string | null }): string | null {
  if (!item.moq) return null;
  return `${new Intl.NumberFormat('en-IN').format(item.moq)} ${item.moqUnit ?? ''}`.trim();
}

export function locationText(item: { city?: string | null; state?: string | null }): string {
  return [item.city, item.state].filter(Boolean).join(', ') || 'India';
}

export function businessTypeLabel(type: string): string {
  return BUSINESS_TYPE_LABELS[type as BusinessType] ?? type;
}

export function yearsSince(year: number | null | undefined, now = new Date()): number | null {
  if (!year) return null;
  return Math.max(1, now.getFullYear() - year);
}

const relative = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });

/** "3 hours ago", "yesterday". */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function budgetText(budget: number | null): string | null {
  return budget === null ? null : formatINR(budget);
}

/** "Get Best Price" on product cards: the product page opens the enquiry modal on arrival. */
export function enquireHref(product: { slug: string }): string {
  return `/product/${product.slug}?enquire=1`;
}

/** Pre-filled requirement form, e.g. after an enquiry: "get quotes from more suppliers". */
export function requirementHref(fields: {
  product?: string;
  category?: string;
  quantity?: string | null;
  unit?: string | null;
}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `/post-requirement?${query}` : '/post-requirement';
}
