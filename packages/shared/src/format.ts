const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrFormatterPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format rupees with Indian digit grouping: 1250000 → "₹12,50,000". */
export function formatINR(amount: number, options: { paise?: boolean } = {}): string {
  return (options.paise ? inrFormatterPaise : inrFormatter).format(amount);
}

/**
 * "₹500 – ₹1,200 / Piece", "₹500 / Piece", or null when no price is set
 * (the UI then shows "Ask for price").
 */
export function formatPriceRange(
  min: number | null | undefined,
  max: number | null | undefined,
  unit?: string | null,
): string | null {
  const suffix = unit ? ` / ${unit}` : '';
  const low = min ?? max;
  if (low == null) return null;
  if (min != null && max != null && max > min) {
    return `${formatINR(min)} – ${formatINR(max)}${suffix}`;
  }
  return `${formatINR(low)}${suffix}`;
}

/**
 * URL slug: lowercase ASCII words joined by hyphens, max `max` characters, never ending in a
 * hyphen. "Basmati Rice (1121) – Premium" → "basmati-rice-1121-premium".
 */
export function slugify(text: string, max = 80): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}
