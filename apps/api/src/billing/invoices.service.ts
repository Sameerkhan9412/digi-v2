import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  documentNumber,
  ERROR_CODES,
  financialYear,
  GST_STATE_CODES,
  gstStateCode,
  type InvoiceDocument,
  type InvoiceLine,
  type InvoiceParty,
  type InvoiceRow,
  placeOfSupply,
} from '@digimart/shared';
import {
  invoiceDocumentFromRecord,
  invoiceFilename,
  renderInvoicePdf,
} from '@digimart/shared/server';
import { type Invoice, InvoiceType, Prisma } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

/** Buyer snapshot stored on the payment at order time (the invoice must match the order). */
export interface BuyerSnapshot extends InvoiceParty {
  intraState: boolean;
}

export interface PaymentForInvoice {
  id: string;
  companyId: string;
  description: string;
  listPricePaise: number;
  adjustmentPaise: number;
  taxablePaise: number;
  gstPaise: number;
  amountPaise: number;
  razorpayPaymentId: string | null;
  details: Prisma.JsonValue;
}

const asObject = (value: Prisma.JsonValue): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

/** Splits a GST amount the way the original invoice did. */
function splitGst(gstPaise: number, intraState: boolean) {
  if (!intraState) return { cgstPaise: 0, sgstPaise: 0, igstPaise: gstPaise };
  const cgstPaise = Math.floor(gstPaise / 2);
  return { cgstPaise, sgstPaise: gstPaise - cgstPaise, igstPaise: 0 };
}

const invoiceRowSelect = {
  id: true,
  number: true,
  type: true,
  issuedAt: true,
  taxablePaise: true,
  cgstPaise: true,
  sgstPaise: true,
  igstPaise: true,
  totalPaise: true,
  lines: true,
  originalInvoice: { select: { number: true } },
} satisfies Prisma.InvoiceSelect;

export function toInvoiceRow(
  row: Prisma.InvoiceGetPayload<{ select: typeof invoiceRowSelect }>,
): InvoiceRow {
  const lines = (Array.isArray(row.lines) ? row.lines : []) as unknown as InvoiceLine[];
  return {
    id: row.id,
    number: row.number,
    type: row.type,
    description: lines[0]?.description ?? '',
    issuedAt: row.issuedAt.toISOString(),
    taxablePaise: row.taxablePaise,
    gstPaise: row.cgstPaise + row.sgstPaise + row.igstPaise,
    totalPaise: row.totalPaise,
    originalNumber: row.originalInvoice?.number ?? null,
  };
}

/** GST tax invoices and credit notes (ADR-0014). */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  /** Our legal identity, from the environment. */
  issuer(): InvoiceDocument['issuer'] {
    const gstin = this.env.INVOICE_GSTIN ?? null;
    const stateCode = gstin?.slice(0, 2) ?? '';
    return {
      name: this.env.INVOICE_LEGAL_NAME ?? 'Digimart 360',
      gstin,
      pan: gstin ? gstin.slice(2, 12) : null,
      address: this.env.INVOICE_ADDRESS ?? '',
      state: GST_STATE_CODES[stateCode] ?? '',
      stateCode,
      email: this.env.INVOICE_EMAIL ?? null,
    };
  }

  /**
   * The buyer's details for the order and whether supply is within our state (CGST + SGST)
   * or across states (IGST). Throws when the place of supply cannot be determined.
   */
  buyerFor(
    company: {
      name: string;
      gstNumber: string | null;
      address: string | null;
      city: string;
      state: string;
      pincode: string | null;
      email: string | null;
    },
    fallbackEmail: string,
  ): BuyerSnapshot {
    const stateCode = gstStateCode({ gstin: company.gstNumber, state: company.state });
    if (!stateCode) {
      throw new AppException(
        ERROR_CODES.BILLING_ADDRESS_INVALID,
        'Set your state in the company profile so we can issue a GST invoice.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ path: 'state', message: 'Choose an Indian state or union territory' }],
      );
    }
    return {
      name: company.name,
      gstin: company.gstNumber,
      address: [company.address, company.city, company.pincode].filter(Boolean).join(', '),
      state: GST_STATE_CODES[stateCode] ?? company.state,
      stateCode,
      email: company.email ?? fallbackEmail,
      intraState: stateCode === this.issuer().stateCode,
    };
  }

  /** Allocates the next gap-free number inside the caller's transaction (row-locked). */
  private async nextNumber(
    tx: Prisma.TransactionClient,
    type: InvoiceType,
    at: Date,
  ): Promise<{ number: string; fy: string }> {
    const fy = financialYear(at);
    const rows = await tx.$queryRaw<{ next: number }[]>`
      INSERT INTO "InvoiceSequence" ("id", "next", "createdAt", "updatedAt")
      VALUES (${`${type}:${fy}`}, 2, now(), now())
      ON CONFLICT ("id") DO UPDATE
        SET "next" = "InvoiceSequence"."next" + 1, "updatedAt" = now()
      RETURNING "next"`;
    const sequence = Number(rows[0]!.next) - 1;
    const prefix =
      type === InvoiceType.INVOICE ? this.env.INVOICE_PREFIX : this.env.CREDIT_NOTE_PREFIX;
    return { number: documentNumber(prefix, fy, sequence), fy };
  }

  /** Issues the tax invoice for a paid order, in the fulfilment transaction. */
  async issueForPayment(
    tx: Prisma.TransactionClient,
    payment: PaymentForInvoice,
    line: { description: string },
    at: Date,
  ): Promise<Invoice> {
    const details = asObject(payment.details);
    const buyer = details.buyer as BuyerSnapshot;
    const { intraState, ...buyerParty } = buyer;
    const { number, fy } = await this.nextNumber(tx, InvoiceType.INVOICE, at);
    return tx.invoice.create({
      data: {
        number,
        type: InvoiceType.INVOICE,
        companyId: payment.companyId,
        paymentId: payment.id,
        financialYear: fy,
        issuedAt: at,
        issuer: this.issuer() as unknown as Prisma.InputJsonValue,
        buyer: buyerParty,
        lines: [
          {
            description: line.description,
            sac: this.env.INVOICE_SAC,
            quantity: 1,
            unitPaise: payment.listPricePaise,
            amountPaise: payment.listPricePaise,
          },
        ] satisfies InvoiceLine[],
        adjustmentPaise: payment.adjustmentPaise,
        adjustmentLabel:
          payment.adjustmentPaise > 0 ? ((details.adjustmentLabel as string) ?? null) : null,
        taxablePaise: payment.taxablePaise,
        ...splitGst(payment.gstPaise, intraState),
        totalPaise: payment.amountPaise,
        placeOfSupply: placeOfSupply(buyer.stateCode),
      },
    });
  }

  /**
   * Credit note for a refund: the refunded amount (GST-inclusive) split back into taxable value
   * and tax in the original invoice's proportion.
   */
  async issueCreditNote(
    tx: Prisma.TransactionClient,
    input: { refundId: string; amountPaise: number; paymentId: string },
    at: Date,
  ): Promise<Invoice | null> {
    const original = await tx.invoice.findFirst({
      where: { paymentId: input.paymentId, type: InvoiceType.INVOICE },
    });
    if (!original) return null;
    const taxable = Math.round((input.amountPaise * original.taxablePaise) / original.totalPaise);
    const gst = input.amountPaise - taxable;
    const intraState = original.igstPaise === 0 && original.cgstPaise > 0;
    const { number, fy } = await this.nextNumber(tx, InvoiceType.CREDIT_NOTE, at);
    const originalLines = original.lines as unknown as InvoiceLine[];
    return tx.invoice.create({
      data: {
        number,
        type: InvoiceType.CREDIT_NOTE,
        companyId: original.companyId,
        paymentId: input.paymentId,
        refundId: input.refundId,
        originalInvoiceId: original.id,
        financialYear: fy,
        issuedAt: at,
        issuer: original.issuer as Prisma.InputJsonValue,
        buyer: original.buyer as Prisma.InputJsonValue,
        lines: [
          {
            description: `Refund: ${originalLines[0]?.description ?? 'services'}`,
            sac: originalLines[0]?.sac ?? this.env.INVOICE_SAC,
            quantity: 1,
            unitPaise: taxable,
            amountPaise: taxable,
          },
        ] satisfies InvoiceLine[],
        taxablePaise: taxable,
        ...splitGst(gst, intraState),
        totalPaise: input.amountPaise,
        placeOfSupply: original.placeOfSupply,
      },
    });
  }

  async listForCompany(
    companyId: string,
    page: PageRequest,
  ): Promise<{ items: InvoiceRow[]; total: number }> {
    const where = { companyId };
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: invoiceRowSelect,
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items: rows.map(toInvoiceRow), total };
  }

  rowsForPayment(paymentId: string): Promise<InvoiceRow[]> {
    return this.prisma.invoice
      .findMany({
        where: { paymentId },
        orderBy: { issuedAt: 'asc' },
        select: invoiceRowSelect,
      })
      .then((rows) => rows.map(toInvoiceRow));
  }

  /** PDF of one invoice; `companyId` null = any company (admins). */
  async pdf(id: string, companyId: string | null): Promise<{ filename: string; body: Buffer }> {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, ...(companyId ? { companyId } : {}) },
      include: {
        originalInvoice: { select: { number: true } },
        payment: { select: { razorpayPaymentId: true } },
      },
    });
    if (!invoice) {
      throw new AppException(
        ERROR_CODES.INVOICE_NOT_FOUND,
        'Invoice not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const body = await renderInvoicePdf(
      invoiceDocumentFromRecord(invoice, invoice.payment.razorpayPaymentId),
    );
    return { filename: invoiceFilename(invoice.number), body };
  }
}
