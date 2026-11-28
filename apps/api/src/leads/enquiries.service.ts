import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type createEnquirySchema,
  ERROR_CODES,
  type EnquiryCreated,
  type EnquirySummary,
  LEAD_RULES,
  type RevealedContact,
  type SellerEnquiryDetail,
  type SellerEnquiryQuery,
} from '@digimart/shared';
import {
  CompanyStatus,
  EnquiryStatus,
  LeadSource,
  MessageKind,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { type PageRequest } from '../common/pagination';
import { MessagingService, threadSubject, unreadWhere } from '../messaging/messaging.service';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { GuestClaimService } from './guest-claim.service';

type Db = Prisma.TransactionClient | PrismaService;

const summarySelect = {
  id: true,
  status: true,
  source: true,
  name: true,
  city: true,
  quantity: true,
  unit: true,
  isRead: true,
  lastMessageAt: true,
  createdAt: true,
  requirementId: true,
  product: { select: { id: true, name: true, slug: true } },
  requirement: { select: { title: true } },
  company: { select: { id: true, name: true, slug: true } },
  messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true } },
} satisfies Prisma.EnquirySelect;

type SummaryRow = Prisma.EnquiryGetPayload<{ select: typeof summarySelect }>;

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

function snippet(text: string | undefined, max = 140): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Enquiries are leads for sellers and conversation threads for both sides (ADR-0009).
 * Sellers see buyer contact details because the buyer chose to contact them.
 */
@Injectable()
export class EnquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly notifications: NotificationService,
    private readonly claims: GuestClaimService,
    private readonly analytics: AnalyticsService,
  ) {}

  private toSummary(row: SummaryRow, unread: number): EnquirySummary {
    return {
      id: row.id,
      status: row.status,
      source: row.source,
      subject: threadSubject(row),
      product: row.product,
      requirementId: row.requirementId,
      buyerName: row.name,
      buyerCity: row.city,
      company: row.company,
      quantity: row.quantity,
      unit: row.unit,
      isRead: row.isRead,
      lastMessage: snippet(row.messages[0]?.body),
      lastMessageAt: row.lastMessageAt.toISOString(),
      unreadCount: unread,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async unreadMap(ids: string[], userId: string): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.message.groupBy({
      by: ['enquiryId'],
      where: { enquiryId: { in: ids }, ...unreadWhere(userId) },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.enquiryId, r._count._all]));
  }

  /**
   * Creates an enquiry and its thread, and notifies the seller. `options.companyId` restricts it
   * to one company (a seller's own website, ADR-0017); `options.source` tags where it came from.
   */
  async create(
    input: z.output<typeof createEnquirySchema>,
    user: AuthUser | undefined,
    options: { source?: LeadSource; companyId?: string; siteHost?: string } = {},
  ): Promise<EnquiryCreated> {
    const target = input.productId
      ? await this.prisma.product.findFirst({
          where: {
            id: input.productId,
            status: ProductStatus.ACTIVE,
            company: { status: CompanyStatus.APPROVED },
          },
          select: {
            id: true,
            name: true,
            slug: true,
            company: { select: { id: true, name: true, slug: true, ownerId: true } },
          },
        })
      : null;
    const company = target
      ? target.company
      : await this.prisma.company.findFirst({
          where: { slug: input.companySlug, status: CompanyStatus.APPROVED },
          select: { id: true, name: true, slug: true, ownerId: true },
        });
    if (
      !company ||
      (input.productId && !target) ||
      (options.companyId && company.id !== options.companyId)
    ) {
      throw new AppException(
        input.productId ? ERROR_CODES.PRODUCT_NOT_FOUND : ERROR_CODES.COMPANY_NOT_FOUND,
        input.productId ? 'Product not found.' : 'Company not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (user && (user.companyId === company.id || company.ownerId === user.id)) {
      throw new AppException(
        ERROR_CODES.CANNOT_ENQUIRE_OWN_COMPANY,
        'You cannot send an enquiry to your own company.',
        HttpStatus.FORBIDDEN,
      );
    }

    let email = input.email;
    if (user) {
      const [account, todayCount] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: user.id }, select: { email: true } }),
        this.prisma.enquiry.count({
          where: { buyerId: user.id, createdAt: { gte: startOfToday() } },
        }),
      ]);
      if (todayCount >= LEAD_RULES.DAILY_ENQUIRIES) {
        throw new AppException(
          ERROR_CODES.ENQUIRY_DAILY_LIMIT,
          'You have reached today’s enquiry limit. Please try again tomorrow.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      email = account?.email ?? email; // signed-in buyers always use their verified address
    }

    const enquiry = await this.prisma.$transaction(async (tx) => {
      const created = await tx.enquiry.create({
        data: {
          companyId: company.id,
          productId: target?.id ?? null,
          buyerId: user?.id ?? null,
          name: input.name,
          email,
          phone: input.phone ?? null,
          city: input.city ?? null,
          quantity: input.quantity ?? null,
          unit: input.unit ?? null,
          message: input.message,
          source: options.source ?? LeadSource.MARKETPLACE,
        },
        select: { id: true, createdAt: true },
      });
      const first = await this.messaging.post(tx, created.id, {
        senderId: user?.id ?? null,
        body: input.message,
        at: created.createdAt,
      });
      return { ...created, firstMessageId: first.id };
    });
    // Live: the seller's open inbox shows the enquiry as it arrives (ADR-0026).
    void this.messaging.announce(enquiry.id, enquiry.firstMessageId);

    await this.analytics.track('enquiry', { companyId: company.id, productId: target?.id ?? null });

    const subject = target?.name ?? 'your company';
    await this.notifications.notify({
      userId: company.ownerId,
      type: 'ENQUIRY_NEW',
      title:
        options.source === LeadSource.WEBSITE
          ? `New enquiry from your website${options.siteHost ? ` (${options.siteHost})` : ''}`
          : `New enquiry for ${subject}`,
      body: `${input.name}${input.city ? ` from ${input.city}` : ''}: ${snippet(input.message, 200) ?? ''}`,
      link: `/seller/enquiries/${enquiry.id}`,
      details: [
        ['Buyer', input.name],
        ...(input.quantity
          ? ([['Quantity', `${input.quantity} ${input.unit ?? ''}`.trim()]] as [string, string][])
          : []),
        ...(input.city ? ([['City', input.city]] as [string, string][]) : []),
      ],
      ctaLabel: 'View enquiry',
    });

    return {
      id: enquiry.id,
      threadId: enquiry.id,
      company: { name: company.name, slug: company.slug },
      product: target ? { id: target.id, name: target.name, slug: target.slug } : null,
      createdAt: enquiry.createdAt.toISOString(),
    };
  }

  /* ───────────── seller side ───────────── */

  requireCompany(user: AuthUser): string {
    if (!user.companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Complete seller onboarding first.',
        HttpStatus.FORBIDDEN,
      );
    }
    return user.companyId;
  }

  async sellerList(user: AuthUser, query: SellerEnquiryQuery, page: PageRequest) {
    const companyId = this.requireCompany(user);
    const where: Prisma.EnquiryWhereInput = {
      companyId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.unread !== undefined ? { isRead: !query.unread } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { message: { contains: query.q, mode: 'insensitive' } },
              { product: { name: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: summarySelect,
      }),
      this.prisma.enquiry.count({ where }),
    ]);
    const unread = await this.unreadMap(
      rows.map((r) => r.id),
      user.id,
    );
    return { items: rows.map((row) => this.toSummary(row, unread.get(row.id) ?? 0)), total };
  }

  async sellerDetail(user: AuthUser, id: string): Promise<SellerEnquiryDetail> {
    const companyId = this.requireCompany(user);
    const row = await this.prisma.enquiry.findFirst({
      where: { id, companyId },
      select: {
        ...summarySelect,
        email: true,
        phone: true,
        message: true,
        quotations: { select: { id: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!row) throw this.notFound();
    if (!row.isRead) await this.prisma.enquiry.update({ where: { id }, data: { isRead: true } });
    const unread = await this.unreadMap([id], user.id);
    return {
      ...this.toSummary({ ...row, isRead: true }, unread.get(id) ?? 0),
      buyerEmail: row.email,
      buyerPhone: row.phone,
      message: row.message,
      quotationIds: row.quotations.map((q) => q.id),
    };
  }

  async updateStatus(
    user: AuthUser,
    id: string,
    status: EnquiryStatus,
  ): Promise<SellerEnquiryDetail> {
    const companyId = this.requireCompany(user);
    const result = await this.prisma.enquiry.updateMany({
      where: { id, companyId },
      data: { status },
    });
    if (result.count === 0) throw this.notFound();
    return this.sellerDetail(user, id);
  }

  /** Seller's enquiry for quoting; throws ENQUIRY_NOT_FOUND unless it belongs to the company. */
  async forCompany(db: Db, id: string, companyId: string) {
    const enquiry = await db.enquiry.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        buyerId: true,
        email: true,
        name: true,
        product: { select: { name: true } },
        requirement: { select: { title: true } },
        source: true,
      },
    });
    if (!enquiry) throw this.notFound();
    return enquiry;
  }

  /** The conversation for a quotation on a buy lead: one thread per (company, requirement). */
  async threadForRequirement(
    db: Db,
    companyId: string,
    requirement: {
      id: string;
      buyerId: string | null;
      title: string;
      contactName: string;
      contactEmail: string;
      contactPhone: string | null;
      city: string | null;
      quantity: string | null;
      unit: string | null;
    },
  ): Promise<{ id: string; isNew: boolean }> {
    const existing = await db.enquiry.findFirst({
      where: { companyId, requirementId: requirement.id, source: LeadSource.BUY_LEAD },
      select: { id: true },
    });
    if (existing) return { id: existing.id, isNew: false };
    const created = await db.enquiry.create({
      data: {
        companyId,
        requirementId: requirement.id,
        buyerId: requirement.buyerId,
        name: requirement.contactName,
        email: requirement.contactEmail,
        phone: requirement.contactPhone,
        city: requirement.city,
        quantity: requirement.quantity,
        unit: requirement.unit,
        message: requirement.title,
        source: LeadSource.BUY_LEAD,
        isRead: true,
      },
      select: { id: true },
    });
    return { id: created.id, isNew: true };
  }

  async setStatus(db: Db, id: string, status: EnquiryStatus): Promise<void> {
    await db.enquiry.update({ where: { id }, data: { status } });
  }

  /* ───────────── buyer side ───────────── */

  async buyerList(user: AuthUser, page: PageRequest) {
    await this.claims.claim(user.id);
    const where: Prisma.EnquiryWhereInput = {
      buyerId: user.id,
      source: { not: LeadSource.CONTACT_REVEAL },
    };
    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: summarySelect,
      }),
      this.prisma.enquiry.count({ where }),
    ]);
    const unread = await this.unreadMap(
      rows.map((r) => r.id),
      user.id,
    );
    return { items: rows.map((row) => this.toSummary(row, unread.get(row.id) ?? 0)), total };
  }

  /**
   * "Contact Supplier": reveals the seller's contact details to a signed-in buyer and logs it
   * as a lead in the seller's inbox (once per buyer and company per day).
   */
  async revealContact(
    user: AuthUser,
    companySlug: string,
    productId?: string,
  ): Promise<RevealedContact> {
    const company = await this.prisma.company.findFirst({
      where: { slug: companySlug, status: CompanyStatus.APPROVED },
      select: {
        id: true,
        name: true,
        slug: true,
        ownerId: true,
        contactPerson: true,
        phone: true,
        email: true,
        website: true,
      },
    });
    if (!company)
      throw new AppException(
        ERROR_CODES.COMPANY_NOT_FOUND,
        'Company not found.',
        HttpStatus.NOT_FOUND,
      );
    if (company.ownerId === user.id) {
      throw new AppException(
        ERROR_CODES.CANNOT_ENQUIRE_OWN_COMPANY,
        'This is your own company.',
        HttpStatus.FORBIDDEN,
      );
    }

    const already = await this.prisma.enquiry.findFirst({
      where: {
        companyId: company.id,
        buyerId: user.id,
        source: LeadSource.CONTACT_REVEAL,
        createdAt: { gte: startOfToday() },
      },
      select: { id: true },
    });
    if (!already) {
      const buyer = await this.prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { name: true, email: true, phone: true },
      });
      const product = productId
        ? await this.prisma.product.findFirst({
            where: { id: productId, companyId: company.id },
            select: { id: true, name: true },
          })
        : null;
      const body = `${buyer.name ?? 'A buyer'} viewed your contact details${product ? ` on ${product.name}` : ''}.`;
      let announced: { threadId: string; messageId: string } | undefined;
      await this.prisma.$transaction(async (tx) => {
        const lead = await tx.enquiry.create({
          data: {
            companyId: company.id,
            productId: product?.id ?? null,
            buyerId: user.id,
            name: buyer.name ?? buyer.email,
            email: buyer.email,
            phone: buyer.phone,
            message: body,
            source: LeadSource.CONTACT_REVEAL,
          },
          select: { id: true },
        });
        const note = await this.messaging.post(tx, lead.id, {
          senderId: null,
          kind: MessageKind.SYSTEM,
          body,
        });
        announced = { threadId: lead.id, messageId: note.id };
      });
      if (announced) void this.messaging.announce(announced.threadId, announced.messageId);
      await this.analytics.track('contactReveal', {
        companyId: company.id,
        productId: product?.id ?? null,
      });
      await this.notifications.notify({
        userId: company.ownerId,
        type: 'ENQUIRY_NEW',
        title: 'A buyer viewed your contact details',
        body,
        link: '/seller/enquiries?status=NEW',
        ctaLabel: 'View lead',
      });
    }
    return {
      company: { name: company.name, slug: company.slug },
      person: company.contactPerson,
      phone: company.phone,
      email: company.email,
      website: company.website,
    };
  }

  private notFound(): AppException {
    return new AppException(
      ERROR_CODES.ENQUIRY_NOT_FOUND,
      'Enquiry not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}
