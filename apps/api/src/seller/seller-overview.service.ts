import { Injectable } from '@nestjs/common';
import { type SellerOverview, sellerEnquiryQuerySchema } from '@digimart/shared';
import { ProductStatus, QuotationStatus } from '@prisma/client';
import { type AuthUser } from '../auth/auth.types';
import { toImageOrNull } from '../common/media/images';
import { startOfMonthInIndia } from '../common/time';
import { EnquiriesService } from '../leads/enquiries.service';
import { RequirementsService } from '../leads/requirements.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from '../reviews/reviews.service';
import {
  completenessOf,
  SellerCompanyService,
  sellerCompanySelect,
} from './seller-company.service';

const LATEST_ENQUIRIES = 5;

/** `GET /seller/overview`: everything the dashboard home needs in one call. */
@Injectable()
export class SellerOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companies: SellerCompanyService,
    private readonly enquiries: EnquiriesService,
    private readonly requirements: RequirementsService,
    private readonly reviews: ReviewsService,
  ) {}

  async overview(user: AuthUser, now = new Date()): Promise<SellerOverview> {
    const companyId = this.companies.requireCompany(user);
    const monthStart = startOfMonthInIndia(now);

    const [company, byStatus, views, enquiriesThisMonth, unread, openLeads, quotesSent, accepted] =
      await Promise.all([
        this.prisma.company.findUniqueOrThrow({
          where: { id: companyId },
          select: sellerCompanySelect,
        }),
        this.prisma.product.groupBy({
          by: ['status'],
          where: { companyId },
          _count: { _all: true },
        }),
        this.prisma.product.aggregate({ where: { companyId }, _sum: { views: true } }),
        this.prisma.enquiry.count({ where: { companyId, createdAt: { gte: monthStart } } }),
        this.prisma.enquiry.count({ where: { companyId, isRead: false } }),
        this.requirements.openLeadCount(user, companyId),
        this.prisma.quotation.count({ where: { companyId, createdAt: { gte: monthStart } } }),
        this.prisma.quotation.count({ where: { companyId, status: QuotationStatus.ACCEPTED } }),
      ]);
    const [rating, latest] = await Promise.all([
      this.reviews.companySummary(companyId),
      this.enquiries.sellerList(user, sellerEnquiryQuerySchema.parse({ limit: LATEST_ENQUIRIES }), {
        offset: 0,
        limit: LATEST_ENQUIRIES,
        page: 1,
      }),
    ]);

    const count = (status: ProductStatus) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;
    return {
      company: {
        id: company.id,
        name: company.name,
        slug: company.slug,
        status: company.status,
        statusReason: company.statusReason,
        isVerified: company.isVerified,
        logo: toImageOrNull(company.logo, `${company.name} logo`),
      },
      completeness: completenessOf(company),
      stats: {
        productViews: views._sum.views ?? 0,
        products: {
          total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
          active: count(ProductStatus.ACTIVE),
          draft: count(ProductStatus.DRAFT),
          pending: count(ProductStatus.PENDING),
          rejected: count(ProductStatus.REJECTED),
        },
        enquiriesThisMonth,
        unreadEnquiries: unread,
        openLeads,
        quotesSentThisMonth: quotesSent,
        quotesAccepted: accepted,
      },
      rating,
      latestEnquiries: latest.items,
    };
  }
}
