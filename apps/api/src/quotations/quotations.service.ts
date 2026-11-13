import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type createQuotationSchema,
  ERROR_CODES,
  formatINR,
  type Quotation,
} from '@digimart/shared';
import { EnquiryStatus, MessageKind, Prisma, QuotationStatus } from '@prisma/client';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { EnquiriesService } from '../leads/enquiries.service';
import { GuestClaimService } from '../leads/guest-claim.service';
import { RequirementsService } from '../leads/requirements.service';
import { MessagingService } from '../messaging/messaging.service';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from '../reviews/reviews.service';
import { computeQuotation, type QuotationLine, todayInIndia } from './quotation-math';

const quotationSelect = {
  id: true,
  status: true,
  companyId: true,
  buyerId: true,
  enquiryId: true,
  requirementId: true,
  items: true,
  subtotal: true,
  gstPercent: true,
  total: true,
  deliveryDays: true,
  validTill: true,
  terms: true,
  message: true,
  createdAt: true,
  company: {
    select: { id: true, name: true, slug: true, city: true, isVerified: true, ownerId: true },
  },
} satisfies Prisma.QuotationSelect;

type QuotationRow = Prisma.QuotationGetPayload<{ select: typeof quotationSelect }>;

export interface ListQuotationsQuery {
  requirementId?: string;
  enquiryId?: string;
  status?: QuotationStatus;
}

function dateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/**
 * Quotations from sellers to buyers, on an enquiry or on a buy lead. Every quotation lives in
 * a conversation thread (as a QUOTATION message) so negotiation continues on the platform.
 */
@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly enquiries: EnquiriesService,
    private readonly requirements: RequirementsService,
    private readonly messaging: MessagingService,
    private readonly notifications: NotificationService,
    private readonly reviews: ReviewsService,
    private readonly claims: GuestClaimService,
  ) {}

  private async toQuotations(rows: QuotationRow[]): Promise<Quotation[]> {
    const ratings = new Map<string, { average: number; count: number }>();
    await Promise.all(
      [...new Set(rows.map((r) => r.companyId))].map(async (id) =>
        ratings.set(id, await this.reviews.companySummary(id)),
      ),
    );
    const today = todayInIndia();
    return rows.map((row) => {
      const lines = (Array.isArray(row.items) ? row.items : []) as unknown as QuotationLine[];
      const subtotal = row.subtotal.toNumber();
      const total = row.total.toNumber();
      const validTill = dateOnly(row.validTill);
      return {
        id: row.id,
        status: row.status,
        company: {
          id: row.company.id,
          name: row.company.name,
          slug: row.company.slug,
          city: row.company.city,
          isVerified: row.company.isVerified,
          rating: ratings.get(row.companyId) ?? { average: 0, count: 0 },
        },
        enquiryId: row.enquiryId,
        requirementId: row.requirementId,
        items: lines.map((line) => ({
          productId: line.productId ?? null,
          name: line.name,
          quantity: line.quantity,
          unit: line.unit,
          unitPrice: line.unitPrice,
          amount: line.amount,
        })),
        subtotal,
        gstPercent: row.gstPercent.toNumber(),
        gstAmount: Math.round((total - subtotal) * 100) / 100,
        total,
        deliveryDays: row.deliveryDays,
        validTill,
        isExpired: Boolean(validTill && validTill < today),
        terms: row.terms,
        message: row.message,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  async create(user: AuthUser, input: z.output<typeof createQuotationSchema>): Promise<Quotation> {
    const companyId = this.enquiries.requireCompany(user);
    if (input.validTill < todayInIndia()) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Some fields are invalid.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'validTill', message: 'Validity date cannot be in the past', code: 'custom' }],
      );
    }
    const math = computeQuotation(input.items, input.gstPercent);

    const { quotationId, buyerId, buyerEmail, subject, threadId, messageId } =
      await this.prisma.$transaction(async (tx) => {
        let thread: { id: string; buyerId: string | null; email: string; subject: string };
        if (input.enquiryId) {
          const enquiry = await this.enquiries.forCompany(tx, input.enquiryId, companyId);
          thread = {
            id: enquiry.id,
            buyerId: enquiry.buyerId,
            email: enquiry.email,
            subject: enquiry.product?.name ?? enquiry.requirement?.title ?? 'your enquiry',
          };
        } else {
          const requirement = await this.requirements.openForQuote(
            tx,
            input.requirementId as string,
          );
          if (requirement.buyerId && requirement.buyerId === user.id) {
            throw new AppException(
              ERROR_CODES.CANNOT_QUOTE_OWN_REQUIREMENT,
              'You cannot quote on your own requirement.',
              HttpStatus.FORBIDDEN,
            );
          }
          const created = await this.enquiries.threadForRequirement(tx, companyId, requirement);
          thread = {
            id: created.id,
            buyerId: requirement.buyerId,
            email: requirement.contactEmail,
            subject: requirement.title,
          };
        }

        const quotation = await tx.quotation.create({
          data: {
            companyId,
            buyerId: thread.buyerId,
            enquiryId: thread.id,
            requirementId: input.requirementId ?? null,
            items: math.lines as unknown as Prisma.InputJsonValue,
            subtotal: new Prisma.Decimal(math.subtotal),
            gstPercent: new Prisma.Decimal(input.gstPercent),
            total: new Prisma.Decimal(math.total),
            deliveryDays: input.deliveryDays ?? null,
            validTill: new Date(`${input.validTill}T00:00:00.000Z`),
            terms: input.terms ?? null,
            message: input.message ?? null,
          },
          select: { id: true },
        });
        const posted = await this.messaging.post(tx, thread.id, {
          senderId: user.id,
          kind: MessageKind.QUOTATION,
          body:
            input.message ??
            `Quotation: ${formatINR(math.total, { paise: true })} incl. GST, valid till ${input.validTill}.`,
          quotationId: quotation.id,
        });
        await this.enquiries.setStatus(tx, thread.id, EnquiryStatus.QUOTED);
        return {
          quotationId: quotation.id,
          buyerId: thread.buyerId,
          buyerEmail: thread.email,
          subject: thread.subject,
          threadId: thread.id,
          messageId: posted.id,
        };
      });

    void this.messaging.announce(threadId, messageId);

    const quotation = await this.findOrThrow({ id: quotationId });
    await this.notifications.notify({
      userId: buyerId,
      email: buyerId ? null : buyerEmail,
      type: 'QUOTATION_NEW',
      title: `New quotation from ${quotation.company.name}`,
      body: `${quotation.company.name} quoted ${formatINR(math.total, { paise: true })} (incl. GST) for ${subject}.`,
      link: buyerId ? `/buyer/quotations/${quotationId}` : `/messages/${threadId}`,
      details: [
        ['Total (incl. GST)', formatINR(math.total, { paise: true })],
        ['Valid till', input.validTill],
        ...(input.deliveryDays !== undefined
          ? ([['Delivery', `${input.deliveryDays} days`]] as [string, string][])
          : []),
      ],
      ctaLabel: 'View quotation',
    });
    return quotation;
  }

  private async findOrThrow(where: Prisma.QuotationWhereInput): Promise<Quotation> {
    const row = await this.prisma.quotation.findFirst({ where, select: quotationSelect });
    if (!row)
      throw new AppException(
        ERROR_CODES.QUOTATION_NOT_FOUND,
        'Quotation not found.',
        HttpStatus.NOT_FOUND,
      );
    const [quotation] = await this.toQuotations([row]);
    return quotation as Quotation;
  }

  private async page(where: Prisma.QuotationWhereInput, page: PageRequest) {
    const [rows, total] = await Promise.all([
      this.prisma.quotation.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: quotationSelect,
      }),
      this.prisma.quotation.count({ where }),
    ]);
    return { items: await this.toQuotations(rows), total };
  }

  async buyerList(user: AuthUser, query: ListQuotationsQuery, page: PageRequest) {
    await this.claims.claim(user.id);
    return this.page({ buyerId: user.id, ...this.filters(query) }, page);
  }

  async sellerList(user: AuthUser, query: ListQuotationsQuery, page: PageRequest) {
    const companyId = this.enquiries.requireCompany(user);
    return this.page({ companyId, ...this.filters(query) }, page);
  }

  private filters(query: ListQuotationsQuery): Prisma.QuotationWhereInput {
    return {
      ...(query.requirementId ? { requirementId: query.requirementId } : {}),
      ...(query.enquiryId ? { enquiryId: query.enquiryId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
  }

  /** Visible to the buyer and the quoting company only. */
  detail(user: AuthUser, id: string): Promise<Quotation> {
    return this.findOrThrow({
      id,
      OR: [{ buyerId: user.id }, ...(user.companyId ? [{ companyId: user.companyId }] : [])],
    });
  }

  async decide(user: AuthUser, id: string, status: 'ACCEPTED' | 'REJECTED'): Promise<Quotation> {
    const row = await this.prisma.quotation.findFirst({
      where: { id, buyerId: user.id },
      select: quotationSelect,
    });
    if (!row)
      throw new AppException(
        ERROR_CODES.QUOTATION_NOT_FOUND,
        'Quotation not found.',
        HttpStatus.NOT_FOUND,
      );
    if (row.status !== QuotationStatus.SENT) {
      throw new AppException(
        ERROR_CODES.QUOTATION_ALREADY_DECIDED,
        'This quotation has already been answered.',
        HttpStatus.CONFLICT,
      );
    }
    if (status === 'ACCEPTED' && row.validTill && dateOnly(row.validTill)! < todayInIndia()) {
      throw new AppException(
        ERROR_CODES.QUOTATION_EXPIRED,
        'This quotation has expired. Ask the supplier for a fresh quote.',
        HttpStatus.CONFLICT,
      );
    }

    let decision: { threadId: string; messageId: string } | undefined;
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.quotation.updateMany({
        where: { id, status: QuotationStatus.SENT },
        data: { status },
      });
      if (claimed.count !== 1) {
        throw new AppException(
          ERROR_CODES.QUOTATION_ALREADY_DECIDED,
          'This quotation has already been answered.',
          HttpStatus.CONFLICT,
        );
      }
      if (row.enquiryId) {
        if (status === 'ACCEPTED')
          await this.enquiries.setStatus(tx, row.enquiryId, EnquiryStatus.WON);
        const note = await this.messaging.post(tx, row.enquiryId, {
          senderId: null,
          kind: MessageKind.SYSTEM,
          body:
            status === 'ACCEPTED'
              ? 'The buyer accepted this quotation.'
              : 'The buyer declined this quotation.',
          quotationId: id,
        });
        decision = { threadId: row.enquiryId, messageId: note.id };
      }
    });
    if (decision) void this.messaging.announce(decision.threadId, decision.messageId);

    const buyer = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { name: true },
    });
    await this.notifications.notify({
      userId: row.company.ownerId,
      type: 'QUOTATION_UPDATED',
      title: status === 'ACCEPTED' ? 'Your quotation was accepted' : 'Your quotation was declined',
      body: `${buyer?.name ?? 'The buyer'} ${status === 'ACCEPTED' ? 'accepted' : 'declined'} your quotation of ${formatINR(row.total.toNumber(), { paise: true })}.`,
      link: row.enquiryId ? `/messages/${row.enquiryId}` : '/seller/quotations',
      ctaLabel: 'Open conversation',
    });
    return this.findOrThrow({ id });
  }
}
