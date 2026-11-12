import { z } from 'zod';
import { imageSchema } from './schemas/common';

/*
 * Seller analytics and lead matching (ADR-0016). Days are Indian calendar days (IST), the way
 * sellers think about "today".
 */

const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

/** "2026-11-14": the IST calendar day of an instant. */
export function istDay(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The last `days` IST days ending today, oldest first. */
export function lastDays(days: number, now: Date): string[] {
  const today = Date.parse(`${istDay(now)}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) =>
    new Date(today - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
}

export const ANALYTICS_METRICS = [
  'productViews',
  'profileViews',
  'contactReveals',
  'enquiries',
] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];
export type DailyPoint = { date: string } & Record<AnalyticsMetric, number>;

/** Zero-filled daily series for the given days from sparse rows. */
export function fillSeries(
  days: string[],
  rows: ({ date: string } & Partial<Record<AnalyticsMetric, number>>)[],
): DailyPoint[] {
  const byDay = new Map(rows.map((row) => [row.date, row]));
  return days.map((date) => {
    const row = byDay.get(date);
    return {
      date,
      productViews: row?.productViews ?? 0,
      profileViews: row?.profileViews ?? 0,
      contactReveals: row?.contactReveals ?? 0,
      enquiries: row?.enquiries ?? 0,
    };
  });
}

export function sumSeries(series: DailyPoint[]): Record<AnalyticsMetric, number> {
  const totals = { productViews: 0, profileViews: 0, contactReveals: 0, enquiries: 0 };
  for (const point of series) {
    for (const metric of ANALYTICS_METRICS) totals[metric] += point[metric];
  }
  return totals;
}

export const ANALYTICS_RANGES = [30, 90] as const;

export const analyticsQuerySchema = z.object({
  days: z.coerce
    .number()
    .refine((value) => (ANALYTICS_RANGES as readonly number[]).includes(value), {
      error: 'Use 30 or 90',
    })
    .default(30),
});

const totalsSchema = z.object({
  productViews: z.int(),
  profileViews: z.int(),
  contactReveals: z.int(),
  enquiries: z.int(),
});

/** `GET /seller/analytics?days=30|90`. */
export const sellerAnalyticsSchema = z.object({
  days: z.int(),
  /** First and last IST day of the range (inclusive). */
  from: z.string(),
  to: z.string(),
  totals: totalsSchema,
  /** The same totals for the equal-length period just before, for comparisons. */
  previous: totalsSchema,
  /** One point per day, oldest first, zero-filled. */
  series: z.array(totalsSchema.extend({ date: z.string() })),
  topProducts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      status: z.string(),
      image: imageSchema.nullable(),
      views: z.int(),
      enquiries: z.int(),
    }),
  ),
  /** Buy leads matched to this seller in the range. */
  matchedLeads: z.int(),
  /** % of enquiries answered within 24 h over the last 90 days; null without enquiries. */
  responseRate: z.int().nullable(),
});
export type SellerAnalytics = z.output<typeof sellerAnalyticsSchema>;

/* ───────────── lead matching ───────────── */

export const LEAD_MATCH_RULES = {
  /** Sellers notified per buy lead, best-ranked first. */
  MAX_SELLERS_PER_LEAD: 50,
  /** Instant emails per paid seller per day; further matches wait for the digest. */
  INSTANT_PER_SELLER_PER_DAY: 20,
  /** Digest matches older than this are dropped (the lead has moved on). */
  DIGEST_MAX_AGE_DAYS: 7,
  /** Response rate counts enquiries answered within this many hours, over the last 90 days. */
  RESPONSE_WINDOW_HOURS: 24,
  RESPONSE_PERIOD_DAYS: 90,
} as const;

export interface MatchCandidate {
  companyId: string;
  planTier: number;
  /** A live paid term (any plan with a price). */
  paid: boolean;
  city: string;
  state: string;
  responseRate: number | null;
}

export interface RankedMatch extends MatchCandidate {
  rank: number;
  cityMatch: boolean;
  stateMatch: boolean;
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/**
 * Orders sellers for a buy lead: plan tier first, then same city (then same state), then
 * response rate (unknown last), then a stable per-lead shuffle so equal sellers take turns.
 */
export function rankMatches(
  candidates: MatchCandidate[],
  lead: { id: string; city: string | null; state: string | null },
  limit: number = LEAD_MATCH_RULES.MAX_SELLERS_PER_LEAD,
): RankedMatch[] {
  const tieBreak = (companyId: string) => {
    let hash = 0;
    for (const char of `${lead.id}:${companyId}`) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return hash;
  };
  return candidates
    .map((c) => ({
      ...c,
      cityMatch: same(c.city, lead.city),
      stateMatch: same(c.state, lead.state),
    }))
    .sort(
      (a, b) =>
        b.planTier - a.planTier ||
        Number(b.cityMatch) - Number(a.cityMatch) ||
        Number(b.stateMatch) - Number(a.stateMatch) ||
        (b.responseRate ?? -1) - (a.responseRate ?? -1) ||
        tieBreak(a.companyId) - tieBreak(b.companyId),
    )
    .slice(0, limit)
    .map((c, index) => ({ ...c, rank: index + 1 }));
}
