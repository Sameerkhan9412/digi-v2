import { z } from 'zod';
import { LEAD_RULES } from '../constants';
import { emailSchema } from './auth';
import { imageSchema, paginationQuery, queryText } from './common';
import { indianMobileSchema, personNameSchema } from './user';

/* ───────────── shared pieces ───────────── */

export const text = (min: number, max: number) => z.string().trim().min(min).max(max);
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/** Bots fill every field; humans never see this one. Must be empty. */
export const honeypotField = {
  website: z.string().max(0, { error: 'Leave this field empty' }).optional(),
};

/** A Cloudinary upload the client already completed (see POST /media/sign). */
export const attachmentInputSchema = z.object({
  url: z
    .url({ protocol: /^https$/ })
    .refine((url) => url.startsWith('https://res.cloudinary.com/'), {
      error: 'Attachments must be uploaded through Digimart 360',
    }),
  publicId: z.string().min(1).max(255),
  name: z.string().trim().min(1).max(120),
  /** MIME type, e.g. image/jpeg or application/pdf. */
  type: z.string().max(80).optional(),
});
export type AttachmentInput = z.input<typeof attachmentInputSchema>;

export const attachmentSchema = z.object({
  url: z.string(),
  publicId: z.string(),
  name: z.string(),
  type: z.string().nullable(),
});

export const ENQUIRY_STATUSES = ['NEW', 'CONTACTED', 'QUOTED', 'WON', 'LOST'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const LEAD_SOURCES = ['MARKETPLACE', 'WEBSITE', 'BUY_LEAD', 'CONTACT_REVEAL'] as const;
export const REQUIREMENT_STATUSES = ['PENDING', 'OPEN', 'CLOSED', 'SPAM'] as const;
export const QUOTATION_STATUSES = ['SENT', 'ACCEPTED', 'REJECTED'] as const;
export const MESSAGE_KINDS = ['TEXT', 'QUOTATION', 'SYSTEM'] as const;

/* ───────────── enquiries ───────────── */

/**
 * POST /enquiries: "Get Best Price" / "Enquire Now". Exactly one of productId or companySlug.
 * When signed in, the account's name and email are used.
 */
export const createEnquirySchema = z
  .object({
    productId: z.string().min(1).max(40).optional(),
    companySlug: z.string().min(1).max(160).optional(),
    quantity: optionalText(40),
    unit: optionalText(30),
    message: text(10, 2000),
    name: personNameSchema,
    email: emailSchema,
    phone: indianMobileSchema.optional(),
    city: optionalText(80),
    ...honeypotField,
  })
  .refine((v) => Boolean(v.productId) !== Boolean(v.companySlug), {
    error: 'Send either productId or companySlug',
    path: ['productId'],
  });
export type CreateEnquiryInput = z.input<typeof createEnquirySchema>;

export const enquiryCreatedSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  company: z.object({ name: z.string(), slug: z.string() }),
  product: z.object({ id: z.string(), name: z.string(), slug: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type EnquiryCreated = z.output<typeof enquiryCreatedSchema>;

export const sellerEnquiryQuerySchema = z.object({
  status: z.enum(ENQUIRY_STATUSES).optional(),
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  q: queryText(120),
  ...paginationQuery,
});
export type SellerEnquiryQuery = z.output<typeof sellerEnquiryQuerySchema>;

export const enquirySummarySchema = z.object({
  id: z.string(),
  status: z.enum(ENQUIRY_STATUSES),
  source: z.enum(LEAD_SOURCES),
  /** Product name, requirement title, or "General enquiry". */
  subject: z.string(),
  product: z.object({ id: z.string(), name: z.string(), slug: z.string() }).nullable(),
  requirementId: z.string().nullable(),
  buyerName: z.string(),
  buyerCity: z.string().nullable(),
  company: z.object({ id: z.string(), name: z.string(), slug: z.string() }),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  /** Seller side: false until the seller opens it. */
  isRead: z.boolean(),
  lastMessage: z.string().nullable(),
  lastMessageAt: z.iso.datetime(),
  unreadCount: z.int(),
  createdAt: z.iso.datetime(),
});
export type EnquirySummary = z.output<typeof enquirySummarySchema>;

/** Seller view of an enquiry: includes the buyer's contact details (it is their lead). */
export const sellerEnquiryDetailSchema = enquirySummarySchema.extend({
  buyerEmail: z.string(),
  buyerPhone: z.string().nullable(),
  message: z.string(),
  quotationIds: z.array(z.string()),
});
export type SellerEnquiryDetail = z.output<typeof sellerEnquiryDetailSchema>;

export const updateEnquirySchema = z.object({ status: z.enum(ENQUIRY_STATUSES) });

/* ───────────── requirements / buy leads ───────────── */

export const createRequirementSchema = z.object({
  title: text(5, 160),
  /** Category slug (subcategory preferred). */
  category: optionalText(120),
  description: optionalText(4000),
  quantity: optionalText(40),
  unit: optionalText(30),
  budget: z.number().positive().max(1e12).optional(),
  city: optionalText(80),
  state: optionalText(80),
  timeline: optionalText(80),
  attachments: z.array(attachmentInputSchema).max(5).default([]),
  contactName: personNameSchema,
  contactEmail: emailSchema,
  contactPhone: indianMobileSchema.optional(),
  ...honeypotField,
});
export type CreateRequirementInput = z.input<typeof createRequirementSchema>;

export const buyerRequirementSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(REQUIREMENT_STATUSES),
  category: z.object({ name: z.string(), slug: z.string() }).nullable(),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  budget: z.number().nullable(),
  city: z.string().nullable(),
  quotationCount: z.int(),
  createdAt: z.iso.datetime(),
});
export type BuyerRequirement = z.output<typeof buyerRequirementSchema>;

export const updateRequirementSchema = z.object({ status: z.literal('CLOSED') });

export const leadContactSchema = z.object({
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
});

/** Buy lead detail: contact present only once the viewer's company has unlocked it. */
export const buyLeadDetailSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  budget: z.number().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  country: z.string(),
  timeline: z.string().nullable(),
  category: z.object({ name: z.string(), slug: z.string() }).nullable(),
  attachments: z.array(attachmentSchema),
  createdAt: z.iso.datetime(),
  unlocked: z.boolean(),
  contact: leadContactSchema.nullable(),
  quotationCount: z.int(),
});
export type BuyLeadDetail = z.output<typeof buyLeadDetailSchema>;

export const sellerLeadQuerySchema = z.object({
  /** Only leads in the seller's categories (default) or all open leads. */
  scope: z.enum(['matched', 'all']).default('matched'),
  q: queryText(120),
  ...paginationQuery,
});

/* ───────────── contact reveal ───────────── */

export const revealedContactSchema = z.object({
  company: z.object({ name: z.string(), slug: z.string() }),
  person: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  website: z.string().nullable(),
});
export type RevealedContact = z.output<typeof revealedContactSchema>;

/* ───────────── quotations ───────────── */

export const quotationItemInputSchema = z.object({
  productId: z.string().min(1).max(40).optional(),
  name: text(2, 160),
  quantity: z.number().positive().max(1e9),
  unit: text(1, 30),
  unitPrice: z.number().min(0).max(1e10),
});

export const createQuotationSchema = z
  .object({
    enquiryId: z.string().min(1).max(40).optional(),
    requirementId: z.string().min(1).max(40).optional(),
    items: z.array(quotationItemInputSchema).min(1).max(LEAD_RULES.QUOTATION_MAX_ITEMS),
    /** GST %, 0–28. */
    gstPercent: z.number().min(0).max(28).default(18),
    deliveryDays: z.int().min(0).max(365).optional(),
    /** YYYY-MM-DD, today or later. */
    validTill: z.iso.date(),
    terms: optionalText(2000),
    message: optionalText(2000),
  })
  .refine((v) => Boolean(v.enquiryId) !== Boolean(v.requirementId), {
    error: 'Send either enquiryId or requirementId',
    path: ['enquiryId'],
  });
export type CreateQuotationInput = z.input<typeof createQuotationSchema>;

export const quotationSchema = z.object({
  id: z.string(),
  status: z.enum(QUOTATION_STATUSES),
  company: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    city: z.string(),
    isVerified: z.boolean(),
    rating: z.object({ average: z.number(), count: z.int() }),
  }),
  enquiryId: z.string().nullable(),
  requirementId: z.string().nullable(),
  items: z.array(
    z.object({
      productId: z.string().nullable(),
      name: z.string(),
      quantity: z.number(),
      unit: z.string(),
      unitPrice: z.number(),
      amount: z.number(),
    }),
  ),
  subtotal: z.number(),
  gstPercent: z.number(),
  gstAmount: z.number(),
  /** INR, GST included. */
  total: z.number(),
  deliveryDays: z.int().nullable(),
  validTill: z.iso.date().nullable(),
  isExpired: z.boolean(),
  terms: z.string().nullable(),
  message: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type Quotation = z.output<typeof quotationSchema>;

export const quotationListQuerySchema = z.object({
  requirementId: queryText(40),
  enquiryId: queryText(40),
  status: z.enum(QUOTATION_STATUSES).optional(),
  ...paginationQuery,
});

export const decideQuotationSchema = z.object({ status: z.enum(['ACCEPTED', 'REJECTED']) });

/* ───────────── messaging ───────────── */

export const threadSchema = z.object({
  id: z.string(),
  /** The viewer's side of the conversation. */
  role: z.enum(['buyer', 'seller']),
  subject: z.string(),
  counterpart: z.object({ name: z.string(), image: imageSchema.nullable() }),
  status: z.enum(ENQUIRY_STATUSES),
  lastMessage: z.string().nullable(),
  lastMessageAt: z.iso.datetime(),
  unreadCount: z.int(),
});
export type Thread = z.output<typeof threadSchema>;

export const messageSchema = z.object({
  id: z.string(),
  kind: z.enum(MESSAGE_KINDS),
  body: z.string(),
  attachments: z.array(attachmentSchema),
  quotationId: z.string().nullable(),
  /** True when the viewer sent it. */
  mine: z.boolean(),
  senderName: z.string(),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Message = z.output<typeof messageSchema>;

export const sendMessageSchema = z.object({
  body: text(1, 4000),
  attachments: z.array(attachmentInputSchema).max(5).default([]),
});
export type SendMessageInput = z.input<typeof sendMessageSchema>;

export const unreadCountSchema = z.object({ unread: z.int() });
