/**
 * Billing arithmetic shared by the API (orders, invoices), the worker (emails) and the web app
 * (price previews), so every client shows exactly what the invoice will say (ADR-0014).
 * All money is integer paise; prices exclude GST.
 */

export const BILLING_RULES = {
  /** GST on platform services, in basis points (18%). */
  GST_RATE_BPS: 1800,
  CURRENCY: 'INR',
  /** Lead credits spent to unlock one buy lead's contact details. */
  CREDITS_PER_UNLOCK: 1,
  /** Days before a plan ends when reminder emails go out. */
  REMINDER_DAYS: [15, 7, 1] as const,
  /** The plan every company has without an active subscription. */
  FREE_PLAN_CODE: 'free',
  /** Anti-abuse cap on unlocks per company per day (credits are the real limit). */
  MAX_UNLOCKS_PER_DAY: 200,
  /** Admin credit grants and debits per request. */
  MAX_MANUAL_CREDITS: 10_000,
} as const;

const DAY_MS = 24 * 3600 * 1000;

/** Half-up rounding of `value * bps / 10000` in integer arithmetic (no float drift). */
export function percentOf(valuePaise: number, bps: number): number {
  return Math.floor((valuePaise * bps + 5000) / 10_000);
}

export interface GstBreakdown {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  gstPaise: number;
  totalPaise: number;
}

/**
 * GST on a taxable value. Supplier and place of supply in the same state: CGST + SGST
 * (9% + 9%); otherwise IGST (18%). Each component is rounded separately, as on the invoice.
 */
export function gstBreakdown(
  taxablePaise: number,
  intraState: boolean,
  rateBps: number = BILLING_RULES.GST_RATE_BPS,
): GstBreakdown {
  if (!Number.isInteger(taxablePaise) || taxablePaise < 0) {
    throw new RangeError('taxablePaise must be a non-negative integer');
  }
  const cgstPaise = intraState ? percentOf(taxablePaise, rateBps / 2) : 0;
  const sgstPaise = cgstPaise;
  const igstPaise = intraState ? 0 : percentOf(taxablePaise, rateBps);
  const gstPaise = cgstPaise + sgstPaise + igstPaise;
  return {
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    gstPaise,
    totalPaise: taxablePaise + gstPaise,
  };
}

/** Value of the unused whole days of a term (what an upgrade credits back), in paise. */
export function unusedValuePaise(
  pricePaise: number,
  term: { startsAt: Date; endsAt: Date },
  now: Date,
): number {
  const total = term.endsAt.getTime() - term.startsAt.getTime();
  if (total <= 0) return 0;
  const unusedDays = Math.floor(
    Math.max(0, term.endsAt.getTime() - Math.max(now.getTime(), term.startsAt.getTime())) / DAY_MS,
  );
  const totalDays = Math.max(1, Math.round(total / DAY_MS));
  return Math.floor((pricePaise * Math.min(unusedDays, totalDays)) / totalDays);
}

export interface QuotePlan {
  code: string;
  name: string;
  pricePaise: number;
  durationDays: number;
}

export interface CurrentTerm {
  plan: QuotePlan;
  startsAt: Date;
  endsAt: Date;
}

export type PlanAction = 'new' | 'renew' | 'upgrade';

export interface PlanQuote extends GstBreakdown {
  action: PlanAction;
  listPricePaise: number;
  adjustmentPaise: number;
  startsAt: Date;
  endsAt: Date;
  /** Days of the current plan credited back on an upgrade. */
  unusedDays: number;
}

export class PlanChangeError extends Error {
  constructor(
    readonly reason: 'free_plan' | 'downgrade',
    message: string,
  ) {
    super(message);
  }
}

/**
 * Price and dates for buying `plan` today.
 * - No current paid term: a new term starts now.
 * - Same plan: a renewal starts when the current term ends (nothing is lost).
 * - Higher-priced plan: an upgrade starts now; unused days of the current term are credited.
 * - Lower-priced plan while a term is running: refused (buy it after the term ends).
 */
export function quotePlan(
  plan: QuotePlan,
  current: CurrentTerm | null,
  now: Date,
  intraState: boolean,
): PlanQuote {
  if (plan.pricePaise <= 0) {
    throw new PlanChangeError('free_plan', 'The free plan does not need to be bought.');
  }
  const termMs = plan.durationDays * DAY_MS;
  let action: PlanAction = 'new';
  let startsAt = now;
  let adjustmentPaise = 0;
  let unusedDays = 0;

  if (current && current.endsAt > now) {
    if (current.plan.code === plan.code) {
      action = 'renew';
      startsAt = current.endsAt;
    } else if (plan.pricePaise >= current.plan.pricePaise) {
      action = 'upgrade';
      adjustmentPaise = unusedValuePaise(current.plan.pricePaise, current, now);
      unusedDays = Math.floor((current.endsAt.getTime() - now.getTime()) / DAY_MS);
    } else {
      throw new PlanChangeError(
        'downgrade',
        `Your ${current.plan.name} plan runs until ${current.endsAt.toISOString().slice(0, 10)}. You can move to a smaller plan after it ends.`,
      );
    }
  }

  const listPricePaise = plan.pricePaise;
  const taxable = Math.max(0, listPricePaise - adjustmentPaise);
  return {
    action,
    listPricePaise,
    adjustmentPaise: listPricePaise - taxable,
    unusedDays,
    startsAt,
    endsAt: new Date(startsAt.getTime() + termMs),
    ...gstBreakdown(taxable, intraState),
  };
}

/** Indian financial year (April–March, IST) of a date: "2026-27". */
export function financialYear(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 3600 * 1000);
  const year = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** "DM/2026-27/00042". GST rules allow up to 16 characters; this is 16. */
export function documentNumber(prefix: string, fy: string, sequence: number): string {
  return `${prefix}/${fy}/${String(sequence).padStart(5, '0')}`;
}

/** "14,158.82" (Indian digit grouping, always two decimals). */
export function formatPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(`${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
  } else if (n > 0) {
    parts.push(ONES[n] ?? '');
  }
  return parts.join(' ');
}

/** Whole number in Indian words: crore, lakh, thousand. */
function indianWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  if (lakh) parts.push(`${belowThousand(lakh)} Lakh`);
  n %= 1e5;
  const thousand = Math.floor(n / 1000);
  if (thousand) parts.push(`${belowThousand(thousand)} Thousand`);
  n %= 1000;
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

/** "Rupees Fourteen Thousand One Hundred Fifty Eight and Eighty Two Paise Only". */
export function rupeesInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return `Rupees ${indianWords(rupees)}${rest ? ` and ${indianWords(rest)} Paise` : ''} Only`;
}

/** GST state codes (place of supply). */
export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const ALIASES: Record<string, string> = {
  'nct of delhi': '07',
  'new delhi': '07',
  orissa: '21',
  pondicherry: '34',
  'daman and diu': '26',
  'dadra and nagar haveli': '26',
};

const normalise = (value: string) =>
  value
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Two-digit GST state code for a buyer: from the GSTIN when there is one (it is
 * authoritative), else from the state name. Null when neither is recognised.
 */
export function gstStateCode(input: {
  gstin?: string | null;
  state?: string | null;
}): string | null {
  const fromGstin = input.gstin?.slice(0, 2);
  if (fromGstin && GST_STATE_CODES[fromGstin]) return fromGstin;
  if (!input.state) return null;
  const name = normalise(input.state);
  const match = Object.entries(GST_STATE_CODES).find(([, state]) => normalise(state) === name);
  return match?.[0] ?? ALIASES[name] ?? null;
}

/** "29-Karnataka" as printed on invoices. */
export function placeOfSupply(code: string): string {
  return `${code}-${GST_STATE_CODES[code] ?? 'Unknown'}`;
}

/* ───────────── invoice document (what the PDF shows; stored as a snapshot) ───────────── */

export interface InvoiceParty {
  name: string;
  gstin: string | null;
  address: string;
  state: string;
  stateCode: string;
  email: string | null;
}

export interface InvoiceLine {
  description: string;
  /** Services Accounting Code. */
  sac: string;
  quantity: number;
  unitPaise: number;
  amountPaise: number;
}

export interface InvoiceDocument {
  type: 'INVOICE' | 'CREDIT_NOTE';
  number: string;
  /** ISO date-time. */
  issuedAt: string;
  /** Credit notes: the invoice being reduced. */
  originalNumber: string | null;
  issuer: InvoiceParty & { pan: string | null };
  buyer: InvoiceParty;
  placeOfSupply: string;
  lines: InvoiceLine[];
  /** Upgrade credit shown as a "less" line (positive number). */
  adjustmentPaise: number;
  adjustmentLabel: string | null;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  paymentReference: string | null;
}

/* ───────────── plan tiers and monthly credits (ADR-0015) ───────────── */

/** Plan visibility tiers; also the badge colour on cards. */
export const PLAN_TIERS = { NONE: 0, SILVER: 1, GOLD: 2, PLATINUM: 3 } as const;
export type PlanTier = 0 | 1 | 2 | 3;
export const PLAN_TIER_LABELS: Record<PlanTier, string> = {
  0: 'No badge',
  1: 'Silver',
  2: 'Gold',
  3: 'Platinum',
};

export const VISIBILITY_RULES = {
  /** Gold and above: products appear in homepage Featured Products. */
  FEATURED_MIN_TIER: PLAN_TIERS.GOLD,
  /** Platinum: the seller's logo appears in the homepage Premium Brands strip. */
  BRANDS_MIN_TIER: PLAN_TIERS.PLATINUM,
  /** At most this many products per seller in the homepage carousel (fair rotation). */
  FEATURED_PER_SELLER: 2,
  /** Search relevance multiplier by tier (relevance still wins; this breaks near-ties). */
  SEARCH_BOOST: { 0: 1, 1: 1, 2: 1.3, 3: 1.5 } as Record<PlanTier, number>,
} as const;

/** Calendar months, clamped to the month's last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/** Monthly instalments in a term: 12 for a year, at least 1. */
export function instalmentCount(durationDays: number): number {
  return Math.max(1, Math.round(durationDays / 30.4375));
}

/**
 * A term's credits split into monthly instalments; any remainder goes to the earliest months
 * (300 → 25 × 12; 100 → 9, 9, 9, 9, 8, …).
 */
export function creditInstalments(creditsPerTerm: number, durationDays: number): number[] {
  const count = instalmentCount(durationDays);
  const base = Math.floor(creditsPerTerm / count);
  const extra = creditsPerTerm - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/** When instalment `n` (1-based) is due: the term start plus n − 1 months. */
export function instalmentDueAt(startsAt: Date, n: number): Date {
  return addMonths(startsAt, n - 1);
}

/** Instalments (1-based numbers) due by `now` that have not been granted yet. */
export function dueInstalments(
  startsAt: Date,
  endsAt: Date,
  durationDays: number,
  granted: readonly number[],
  now: Date,
): number[] {
  // Instalment 0 means the whole term was granted up front (before monthly credits).
  if (granted.includes(0) || now < startsAt) return [];
  const due: number[] = [];
  for (let n = 1; n <= instalmentCount(durationDays); n += 1) {
    const at = instalmentDueAt(startsAt, n);
    if (at > now || at >= endsAt) break;
    if (!granted.includes(n)) due.push(n);
  }
  return due;
}
