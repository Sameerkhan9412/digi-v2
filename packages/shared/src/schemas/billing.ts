import { z } from 'zod';
import { BILLING_RULES } from '../billing';
import { paginationQuery, queryText } from './common';

/*
 * Billing contract (Phase 3, ADR-0014). Money is integer paise; prices exclude GST and every
 * response also carries the GST-inclusive total so clients never compute tax themselves.
 */

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const paise = z.int().min(0);
const codeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Use lower-case letters, digits and hyphens' });

/* ───────────── public pricing ───────────── */

export const planSchema = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  /** Price for one term, excluding GST. */
  pricePaise: z.int(),
  /** Price including 18% GST. */
  totalPaise: z.int(),
  durationDays: z.int(),
  productLimit: z.int(),
  creditsPerTerm: z.int(),
  /** Plan credits arrive monthly; this is the usual monthly amount. */
  creditsPerMonth: z.int(),
  featuredSlots: z.int(),
  premiumBadge: z.boolean(),
  /** 0 none, 1 Silver, 2 Gold (homepage features, search boost), 3 Platinum (+ Premium Brands). */
  tier: z.int().min(0).max(3),
  features: z.array(z.string()),
  isFree: z.boolean(),
});
export type PlanView = z.output<typeof planSchema>;

export const creditPackSchema = z.object({
  code: z.string(),
  name: z.string(),
  credits: z.int(),
  pricePaise: z.int(),
  totalPaise: z.int(),
  /** Price per credit excluding GST, for comparing packs. */
  perCreditPaise: z.int(),
});
export type CreditPackView = z.output<typeof creditPackSchema>;

/** `GET /pricing`. */
export const pricingSchema = z.object({
  plans: z.array(planSchema),
  packs: z.array(creditPackSchema),
  gstPercent: z.number(),
  creditsPerUnlock: z.int(),
});
export type Pricing = z.output<typeof pricingSchema>;

/* ───────────── seller billing ───────────── */

export const SUBSCRIPTION_STATUSES = [
  'SCHEDULED',
  'ACTIVE',
  'EXPIRED',
  'UPGRADED',
  'REFUNDED',
] as const;
export const PAYMENT_KINDS = ['PLAN', 'CREDIT_PACK'] as const;
export const PAYMENT_STATUSES = [
  'CREATED',
  'PAID',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export const REFUND_STATUSES = ['PENDING', 'PROCESSED', 'FAILED'] as const;
export const INVOICE_TYPES = ['INVOICE', 'CREDIT_NOTE'] as const;
export const CREDIT_REASONS = [
  'PLAN_GRANT',
  'PACK_PURCHASE',
  'ADMIN_GRANT',
  'ADMIN_DEBIT',
  'UNLOCK',
  'EXPIRY',
  'REFUND_REVERSAL',
] as const;
export type CreditReason = (typeof CREDIT_REASONS)[number];

const termSchema = z.object({
  id: z.string(),
  planCode: z.string(),
  planName: z.string(),
  status: z.enum(SUBSCRIPTION_STATUSES),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
});

/** `GET /seller/billing`: what the seller has now and how much of it is used. */
export const billingSummarySchema = z.object({
  plan: planSchema,
  /** The running paid term; null on the free plan. */
  subscription: termSchema.extend({ daysLeft: z.int() }).nullable(),
  /** A paid renewal that starts when the current term ends. */
  renewal: termSchema.nullable(),
  usage: z.object({
    products: z.object({ used: z.int(), limit: z.int() }),
    featured: z.object({ used: z.int(), limit: z.int() }),
  }),
  credits: z.object({
    balance: z.int(),
    /** Credits that expire within 30 days (plan credits), if any. */
    expiringSoon: z.object({ amount: z.int(), expiresAt: z.iso.datetime() }).nullable(),
    /** The next monthly plan-credit instalment, if any. */
    next: z.object({ amount: z.int(), at: z.iso.datetime() }).nullable(),
  }),
  paymentsEnabled: z.boolean(),
});
export type BillingSummary = z.output<typeof billingSummarySchema>;

export const creditTransactionSchema = z.object({
  id: z.string(),
  amount: z.int(),
  reason: z.enum(CREDIT_REASONS),
  /** Grants: credits left in this lot. */
  remaining: z.int(),
  expiresAt: z.iso.datetime().nullable(),
  note: z.string().nullable(),
  /** Unlocks: the buy lead. */
  requirement: z.object({ id: z.string(), title: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type CreditTransactionView = z.output<typeof creditTransactionSchema>;

export const creditListQuerySchema = z.object({ ...paginationQuery });

export const invoiceRowSchema = z.object({
  id: z.string(),
  number: z.string(),
  type: z.enum(INVOICE_TYPES),
  description: z.string(),
  issuedAt: z.iso.datetime(),
  taxablePaise: z.int(),
  gstPaise: z.int(),
  totalPaise: z.int(),
  /** For credit notes: the invoice they reduce. */
  originalNumber: z.string().nullable(),
});
export type InvoiceRow = z.output<typeof invoiceRowSchema>;

export const paymentRowSchema = z.object({
  id: z.string(),
  kind: z.enum(PAYMENT_KINDS),
  description: z.string(),
  status: z.enum(PAYMENT_STATUSES),
  amountPaise: z.int(),
  refundedPaise: z.int(),
  method: z.string().nullable(),
  createdAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
  invoiceId: z.string().nullable(),
});
export type PaymentRow = z.output<typeof paymentRowSchema>;

export const billingListQuerySchema = z.object({ ...paginationQuery });

/** `POST /seller/products/:id/feature`: use one of the plan's homepage featured slots. */
export const featureProductSchema = z.object({ featured: z.boolean() });

/* ───────────── checkout ───────────── */

/** `POST /payments/orders`. */
export const createOrderSchema = z.object({
  kind: z.enum(PAYMENT_KINDS),
  /** Plan or credit pack code, e.g. "gold" or "credits-100". */
  code: codeSchema,
});
export type CreateOrderInput = z.input<typeof createOrderSchema>;

export const quoteSchema = z.object({
  /** Plans only: new term, renewal (starts when the current one ends) or upgrade. */
  action: z.enum(['new', 'renew', 'upgrade', 'pack']),
  listPricePaise: z.int(),
  /** Credit for unused days of the current plan (upgrades). */
  adjustmentPaise: z.int(),
  unusedDays: z.int(),
  taxablePaise: z.int(),
  cgstPaise: z.int(),
  sgstPaise: z.int(),
  igstPaise: z.int(),
  gstPaise: z.int(),
  totalPaise: z.int(),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
});
export type Quote = z.output<typeof quoteSchema>;

/** Everything Razorpay Checkout needs, plus the breakdown to show before paying. */
export const orderSchema = z.object({
  paymentId: z.string(),
  razorpayOrderId: z.string(),
  /** Public key id (never the secret). */
  razorpayKeyId: z.string(),
  amountPaise: z.int(),
  currency: z.literal('INR'),
  description: z.string(),
  quote: quoteSchema,
  prefill: z.object({
    name: z.string().nullable(),
    email: z.string(),
    contact: z.string().nullable(),
  }),
  companyName: z.string(),
});
export type Order = z.output<typeof orderSchema>;

/** `POST /payments/:id/verify`: the Razorpay Checkout success handler's fields. */
export const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(5).max(64),
  razorpayPaymentId: z.string().trim().min(5).max(64),
  razorpaySignature: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/, { error: 'Invalid signature' }),
});
export type VerifyPaymentInput = z.input<typeof verifyPaymentSchema>;

/** `GET /payments/:id`: polled by the checkout until PAID (or FAILED). */
export const paymentStatusSchema = z.object({
  id: z.string(),
  status: z.enum(PAYMENT_STATUSES),
  kind: z.enum(PAYMENT_KINDS),
  description: z.string(),
  amountPaise: z.int(),
  paidAt: z.iso.datetime().nullable(),
  failureReason: z.string().nullable(),
  invoiceId: z.string().nullable(),
});
export type PaymentStatusView = z.output<typeof paymentStatusSchema>;

/* ───────────── admin ───────────── */

export const adminPlanSchema = planSchema.extend({
  id: z.string(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  activeSubscribers: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminPlan = z.output<typeof adminPlanSchema>;

const planFields = {
  name: text(2, 60),
  description: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v)),
  pricePaise: paise.max(100_000_000),
  durationDays: z.int().min(1).max(1100),
  productLimit: z.int().min(0).max(100_000),
  creditsPerTerm: z.int().min(0).max(100_000),
  featuredSlots: z.int().min(0).max(100),
  premiumBadge: z.boolean(),
  tier: z.int().min(0).max(3),
  features: z.array(text(2, 120)).max(12),
  isActive: z.boolean(),
  sortOrder: z.int().min(0).max(100_000),
};

/** `POST /admin/plans`. Changes to prices apply to new purchases only. */
export const createPlanSchema = z.object({
  code: codeSchema,
  ...planFields,
  durationDays: planFields.durationDays.default(365),
  creditsPerTerm: planFields.creditsPerTerm.default(0),
  featuredSlots: planFields.featuredSlots.default(0),
  premiumBadge: planFields.premiumBadge.default(false),
  tier: planFields.tier.default(0),
  features: planFields.features.default([]),
  isActive: planFields.isActive.default(true),
  sortOrder: planFields.sortOrder.optional(),
});
export type CreatePlanInput = z.input<typeof createPlanSchema>;

/** `PATCH /admin/plans/:id`. The code never changes (clients and payments refer to it). */
export const updatePlanSchema = z
  .object(planFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdatePlanInput = z.input<typeof updatePlanSchema>;

export const adminCreditPackSchema = creditPackSchema.extend({
  id: z.string(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  sold: z.int(),
  updatedAt: z.iso.datetime(),
});
export type AdminCreditPack = z.output<typeof adminCreditPackSchema>;

const packFields = {
  name: text(2, 60),
  credits: z.int().min(1).max(100_000),
  pricePaise: z.int().min(100).max(100_000_000),
  isActive: z.boolean(),
  sortOrder: z.int().min(0).max(100_000),
};

export const createCreditPackSchema = z.object({
  code: codeSchema,
  ...packFields,
  isActive: packFields.isActive.default(true),
  sortOrder: packFields.sortOrder.optional(),
});
export type CreateCreditPackInput = z.input<typeof createCreditPackSchema>;

export const updateCreditPackSchema = z
  .object(packFields)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateCreditPackInput = z.input<typeof updateCreditPackSchema>;

export const adminPaymentQuerySchema = z.object({
  q: queryText(120),
  status: z.enum(PAYMENT_STATUSES).optional(),
  kind: z.enum(PAYMENT_KINDS).optional(),
  companyId: queryText(40),
  ...paginationQuery,
});
export type AdminPaymentQuery = z.output<typeof adminPaymentQuerySchema>;

export const adminPaymentRowSchema = paymentRowSchema.extend({
  company: z.object({ id: z.string(), name: z.string(), slug: z.string() }),
  razorpayOrderId: z.string(),
  razorpayPaymentId: z.string().nullable(),
});
export type AdminPaymentRow = z.output<typeof adminPaymentRowSchema>;

export const adminPaymentDetailSchema = adminPaymentRowSchema.extend({
  listPricePaise: z.int(),
  adjustmentPaise: z.int(),
  taxablePaise: z.int(),
  gstPaise: z.int(),
  failureReason: z.string().nullable(),
  /** Still refundable (amount − refunded − pending refunds). */
  refundablePaise: z.int(),
  payer: z.object({ id: z.string(), name: z.string().nullable(), email: z.string() }).nullable(),
  subscription: termSchema.nullable(),
  invoices: z.array(invoiceRowSchema),
  refunds: z.array(
    z.object({
      id: z.string(),
      amountPaise: z.int(),
      status: z.enum(REFUND_STATUSES),
      reason: z.string(),
      revokes: z.boolean(),
      razorpayRefundId: z.string().nullable(),
      failureReason: z.string().nullable(),
      createdAt: z.iso.datetime(),
      processedAt: z.iso.datetime().nullable(),
    }),
  ),
  events: z.array(
    z.object({
      type: z.string(),
      createdAt: z.iso.datetime(),
      processedAt: z.iso.datetime().nullable(),
      error: z.string().nullable(),
    }),
  ),
});
export type AdminPaymentDetail = z.output<typeof adminPaymentDetailSchema>;

/**
 * `POST /admin/payments/:id/refund`. Omit `amountPaise` for a full refund, which also revokes
 * what was bought (the plan term, or the pack's unspent credits). Partial refunds are goodwill
 * and revoke nothing.
 */
export const refundPaymentSchema = z.object({
  amountPaise: z.int().min(100).optional(),
  reason: text(5, 300),
});
export type RefundPaymentInput = z.input<typeof refundPaymentSchema>;

/** `POST /admin/companies/:id/credits`: positive grants, negative debits. */
export const adjustCreditsSchema = z
  .object({
    amount: z
      .int()
      .min(-BILLING_RULES.MAX_MANUAL_CREDITS)
      .max(BILLING_RULES.MAX_MANUAL_CREDITS)
      .refine((value) => value !== 0, { error: 'Enter a non-zero amount' }),
    reason: text(5, 200),
    /** Grants only; omit for credits that never expire. */
    expiresAt: z.iso.datetime().optional(),
  })
  .refine((value) => !value.expiresAt || value.amount > 0, {
    path: ['expiresAt'],
    error: 'Only grants can expire',
  })
  .refine((value) => !value.expiresAt || new Date(value.expiresAt) > new Date(), {
    path: ['expiresAt'],
    error: 'Choose a date in the future',
  });
export type AdjustCreditsInput = z.input<typeof adjustCreditsSchema>;

export const companyCreditsSchema = z.object({
  balance: z.int(),
  transactions: z.array(creditTransactionSchema),
});
export type CompanyCredits = z.output<typeof companyCreditsSchema>;
