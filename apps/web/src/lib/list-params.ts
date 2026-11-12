/**
 * Helpers for server-rendered list pages (admin tables): read `searchParams` safely and build
 * links that keep the current filters.
 */

export type SearchParams = Record<string, string | string[] | undefined>;

export const firstParam = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Trimmed text parameter, capped, or undefined when empty. */
export function textParam(params: SearchParams, key: string, max = 120): string | undefined {
  const value = firstParam(params[key])?.trim().slice(0, max);
  return value ? value : undefined;
}

/** One of the allowed values, else undefined. */
export function enumParam<T extends string>(
  params: SearchParams,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = firstParam(params[key]);
  return allowed.find((option) => option === value);
}

/** 1-based page number, clamped to 1..100 like the API. */
export function pageParam(params: SearchParams): number {
  const value = Number(firstParam(params.page));
  return Number.isInteger(value) ? Math.min(100, Math.max(1, value)) : 1;
}

/** `base?key=value&…`, skipping empty values and `page=1`. */
export function hrefWith(
  base: string,
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    if (key === 'page' && Number(value) <= 1) continue;
    query.set(key, String(value));
  }
  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}
