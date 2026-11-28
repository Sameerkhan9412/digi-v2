const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

interface Priced {
  priceMin?: number | null;
  priceMax?: number | null;
  priceUnit?: string | null;
}

/** "₹1,200 – ₹1,800 / piece", or "Ask for price" when the seller left it empty. */
export function formatPrice(item: Priced): string {
  const { priceMin, priceMax, priceUnit } = item;
  if (priceMin == null && priceMax == null) return 'Ask for price';
  const unit = priceUnit ? ` / ${priceUnit}` : '';
  if (priceMin != null && priceMax != null && priceMax !== priceMin) {
    return `₹${inr.format(priceMin)} – ₹${inr.format(priceMax)}${unit}`;
  }
  return `₹${inr.format((priceMin ?? priceMax) as number)}${unit}`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : new Date(iso).toLocaleDateString('en-IN');
}
