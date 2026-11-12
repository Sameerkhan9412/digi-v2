import { Controller, Get, Injectable, Query } from '@nestjs/common';
import {
  type AdminDashboard,
  adminDashboardSchema,
  type AuditEntry,
  auditEntrySchema,
  auditQuerySchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import {
  CompanyStatus,
  PaymentStatus,
  ProductStatus,
  RequirementStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { z } from 'zod';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiOkEnvelope, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { AdminController } from './admin.guard';
import { AuditService } from './audit.service';

const DAY = 24 * 3600 * 1000;

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async dashboard(now = new Date()): Promise<AdminDashboard> {
    const weekAgo = new Date(now.getTime() - 7 * DAY);
    const monthAgo = new Date(now.getTime() - 30 * DAY);
    const p = this.prisma;
    const [
      users,
      newUsers,
      blocked,
      companies,
      verified,
      products,
      enquiries,
      enquiries30,
      requirements,
      quotations,
      quotations30,
      reviews,
      hiddenReviews,
      recentActivity,
      revenue,
      activeSubscriptions,
    ] = await Promise.all([
      p.user.count(),
      p.user.count({ where: { createdAt: { gte: weekAgo } } }),
      p.user.count({ where: { isBlocked: true } }),
      p.company.groupBy({ by: ['status'], _count: { _all: true } }),
      p.company.count({ where: { isVerified: true } }),
      p.product.groupBy({ by: ['status'], _count: { _all: true } }),
      p.enquiry.count(),
      p.enquiry.count({ where: { createdAt: { gte: monthAgo } } }),
      p.requirement.groupBy({ by: ['status'], _count: { _all: true } }),
      p.quotation.count(),
      p.quotation.count({ where: { createdAt: { gte: monthAgo } } }),
      p.review.count(),
      p.review.count({ where: { isHidden: true } }),
      this.audit.recent(10),
      p.payment.aggregate({
        where: {
          paidAt: { gte: monthAgo },
          status: {
            in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED, PaymentStatus.REFUNDED],
          },
        },
        _sum: { amountPaise: true, refundedPaise: true },
        _count: { _all: true },
      }),
      p.subscription.count({
        where: {
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.SCHEDULED] },
          startsAt: { lte: now },
          endsAt: { gt: now },
        },
      }),
    ]);

    const tally = <S extends string>(rows: { status: S; _count: { _all: number } }[]) => {
      const map = new Map(rows.map((row) => [row.status, row._count._all]));
      return {
        of: (status: S) => map.get(status) ?? 0,
        total: rows.reduce((sum, row) => sum + row._count._all, 0),
      };
    };
    const c = tally(companies);
    const pr = tally(products);
    const r = tally(requirements);

    return {
      users: { total: users, newThisWeek: newUsers, blocked },
      sellers: {
        total: c.total,
        approved: c.of(CompanyStatus.APPROVED),
        pending: c.of(CompanyStatus.PENDING),
        verified,
      },
      products: {
        total: pr.total,
        active: pr.of(ProductStatus.ACTIVE),
        pending: pr.of(ProductStatus.PENDING),
        rejected: pr.of(ProductStatus.REJECTED),
      },
      enquiries: { total: enquiries, last30Days: enquiries30 },
      requirements: {
        total: r.total,
        open: r.of(RequirementStatus.OPEN),
        pending: r.of(RequirementStatus.PENDING),
      },
      quotations: { total: quotations, last30Days: quotations30 },
      reviews: { total: reviews, hidden: hiddenReviews },
      revenue: {
        last30DaysPaise: (revenue._sum.amountPaise ?? 0) - (revenue._sum.refundedPaise ?? 0),
        paidLast30Days: revenue._count._all,
        activeSubscriptions,
      },
      recentActivity,
    };
  }
}

@AdminController('admin')
@Controller('admin')
export class AdminDashboardController {
  constructor(
    private readonly dashboards: AdminDashboardService,
    private readonly audit: AuditService,
  ) {}

  @Get('dashboard')
  @ApiOperation({
    operationId: 'getAdminDashboard',
    summary: 'Admin home: platform counts, moderation queues and recent admin activity',
  })
  @ApiOkEnvelope({ name: 'AdminDashboard', schema: adminDashboardSchema })
  dashboard(): Promise<AdminDashboard> {
    return this.dashboards.dashboard();
  }

  @Get('activity')
  @ApiOperation({
    operationId: 'listAdminActivity',
    summary: 'Audit log of admin changes (newest first), optionally for one record',
  })
  @ApiZodQuery(auditQuerySchema)
  @ApiOkEnvelope({ name: 'AuditEntryList', schema: z.array(auditEntrySchema) }, { paginated: true })
  async activity(
    @Query(new ZodValidationPipe(auditQuerySchema)) query: z.output<typeof auditQuerySchema>,
  ): Promise<Envelope<AuditEntry[]>> {
    const page = resolvePage(query);
    const result = await this.audit.list(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }
}
