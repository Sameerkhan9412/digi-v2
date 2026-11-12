import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AdminCompanyDetail,
  adminCompanyDetailSchema,
  type AdminCompanyQuery,
  adminCompanyQuerySchema,
  type AdminCompanyRow,
  adminCompanyRowSchema,
  ERROR_CODES,
  moderateCompanySchema,
  updateAdminCompanySchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import { CompanyStatus, Prisma, ProductStatus } from '@prisma/client';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { toImageOrNull } from '../common/media/images';
import { type PageRequest, pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { completenessOf, sellerCompanySelect } from '../seller/seller-company.service';
import { AdminController } from './admin.guard';
import { companyTransition, invalidTransition } from './admin-rules';
import { AuditService } from './audit.service';

type Moderate = z.output<typeof moderateCompanySchema>;
type UpdateBadges = z.output<typeof updateAdminCompanySchema>;

const rowSelect = {
  id: true,
  slug: true,
  name: true,
  logo: true,
  businessType: true,
  city: true,
  state: true,
  status: true,
  statusReason: true,
  isVerified: true,
  gstVerified: true,
  isPremium: true,
  gstNumber: true,
  createdAt: true,
  owner: { select: { id: true, name: true, email: true, isBlocked: true } },
  _count: { select: { products: true } },
} satisfies Prisma.CompanySelect;

const detailSelect = {
  ...sellerCompanySelect,
  ...rowSelect,
  reviewedAt: true,
  verifiedAt: true,
  _count: {
    select: {
      products: { where: { status: ProductStatus.ACTIVE } },
      enquiries: true,
    },
  },
} satisfies Prisma.CompanySelect;

type RowRecord = Prisma.CompanyGetPayload<{ select: typeof rowSelect }>;
type DetailRecord = Prisma.CompanyGetPayload<{ select: typeof detailSelect }>;

const SORTS: Record<AdminCompanyQuery['sort'], Prisma.CompanyOrderByWithRelationInput> = {
  newest: { createdAt: 'desc' },
  // The approval queue is first come, first served.
  oldest: { createdAt: 'asc' },
  name: { name: 'asc' },
};

function toRow(company: RowRecord, productCount: number): AdminCompanyRow {
  return {
    id: company.id,
    slug: company.slug,
    name: company.name,
    logo: toImageOrNull(company.logo, `${company.name} logo`),
    businessType: company.businessType,
    city: company.city,
    state: company.state,
    status: company.status,
    statusReason: company.statusReason,
    isVerified: company.isVerified,
    gstVerified: company.gstVerified,
    isPremium: company.isPremium,
    gstNumber: company.gstNumber,
    owner: company.owner,
    productCount,
    createdAt: company.createdAt.toISOString(),
  };
}

const NOTICE: Record<CompanyStatus, { title: string; body: (reason?: string) => string } | null> = {
  APPROVED: {
    title: 'Your company is approved',
    body: () => 'Your company profile and live products are now visible to buyers on Digimart 360.',
  },
  REJECTED: {
    title: 'Your seller application needs changes',
    body: (reason) =>
      `Reason: ${reason}. Update your company profile and it will be reviewed again.`,
  },
  SUSPENDED: {
    title: 'Your company has been suspended',
    body: (reason) =>
      `Reason: ${reason}. Your listings are hidden from buyers. Contact support to resolve this.`,
  },
  PENDING: null,
};

@Injectable()
export class AdminCompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly cms: CmsService,
  ) {}

  async list(
    query: AdminCompanyQuery,
    page: PageRequest,
  ): Promise<{ items: AdminCompanyRow[]; total: number }> {
    const where: Prisma.CompanyWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.verified !== undefined ? { isVerified: query.verified } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { city: { contains: query.q, mode: 'insensitive' } },
              { gstNumber: { contains: query.q.toUpperCase() } },
              { owner: { email: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.company.findMany({
        where,
        orderBy: [SORTS[query.sort], { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: rowSelect,
      }),
      this.prisma.company.count({ where }),
    ]);
    return { items: rows.map((row) => toRow(row, row._count.products)), total };
  }

  async detail(id: string): Promise<AdminCompanyDetail> {
    const company = await this.prisma.company.findUnique({ where: { id }, select: detailSelect });
    if (!company) throw this.notFound();
    const byStatus = await this.prisma.product.groupBy({
      by: ['status'],
      where: { companyId: id },
      _count: { _all: true },
    });
    return this.toDetail(company, byStatus);
  }

  async moderate(admin: AuthUser, id: string, input: Moderate): Promise<AdminCompanyDetail> {
    const current = await this.prisma.company.findUnique({
      where: { id },
      select: { name: true, status: true, ownerId: true },
    });
    if (!current) throw this.notFound();
    const status = companyTransition(current.status, input.action);
    if (!status) throw invalidTransition('company', current.status, input.action);

    const reason = input.action === 'approve' ? null : (input.reason ?? null);
    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({
        where: { id },
        data: { status, statusReason: reason, reviewedAt: new Date() },
      });
      await this.audit.record(
        {
          actorId: admin.id,
          action: `company.${input.action}`,
          entityType: 'company',
          entityId: id,
          summary: `${ACTION_VERB[input.action]} ${current.name}`,
          reason,
          metadata: { from: current.status, to: status },
        },
        tx,
      );
    });

    const notice = NOTICE[status];
    if (notice) {
      await this.notifications.notify({
        userId: current.ownerId,
        type: 'ACCOUNT',
        title: notice.title,
        body: notice.body(reason ?? undefined),
        link: status === CompanyStatus.REJECTED ? '/seller/profile' : '/seller',
        ctaLabel: status === CompanyStatus.REJECTED ? 'Update your profile' : 'Open dashboard',
      });
    }
    await this.cms.invalidateHome();
    return this.detail(id);
  }

  async updateBadges(
    admin: AuthUser,
    id: string,
    input: UpdateBadges,
  ): Promise<AdminCompanyDetail> {
    const current = await this.prisma.company.findUnique({
      where: { id },
      select: { name: true, gstNumber: true, isVerified: true, gstVerified: true, isPremium: true },
    });
    if (!current) throw this.notFound();
    if (input.gstVerified && !current.gstNumber) {
      throw new AppException(
        ERROR_CODES.GSTIN_REQUIRED,
        'This company has no GSTIN to verify.',
        HttpStatus.CONFLICT,
      );
    }

    const data: Prisma.CompanyUpdateInput = { ...input };
    if (input.isVerified === true && !current.isVerified) data.verifiedAt = new Date();
    if (input.isVerified === false) data.verifiedAt = null;

    const changes = (Object.keys(input) as (keyof UpdateBadges)[])
      .filter((key) => input[key] !== undefined && input[key] !== current[key])
      .map((key) => `${input[key] ? 'added' : 'removed'} ${BADGE_LABEL[key]}`);

    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({ where: { id }, data });
      if (changes.length > 0) {
        await this.audit.record(
          {
            actorId: admin.id,
            action: 'company.badges',
            entityType: 'company',
            entityId: id,
            summary: `${current.name}: ${changes.join(', ')}`,
            metadata: { ...input },
          },
          tx,
        );
      }
    });
    await this.cms.invalidateHome();
    return this.detail(id);
  }

  private toDetail(
    company: DetailRecord,
    byStatus: { status: ProductStatus; _count: { _all: number } }[],
  ): AdminCompanyDetail {
    const counts = { DRAFT: 0, PENDING: 0, ACTIVE: 0, REJECTED: 0 };
    for (const row of byStatus) counts[row.status] = row._count._all;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return {
      ...toRow(company, total),
      banner: toImageOrNull(company.banner, `${company.name} banner`),
      about: company.about,
      yearEstablished: company.yearEstablished,
      employeeCount: company.employeeCount,
      annualTurnover: company.annualTurnover,
      panNumber: company.panNumber,
      iecCode: company.iecCode,
      isExporter: company.isExporter,
      exportCountries: company.exportCountries,
      contactPerson: company.contactPerson,
      email: company.email,
      phone: company.phone,
      website: company.website,
      address: company.address,
      pincode: company.pincode,
      country: company.country,
      reviewedAt: company.reviewedAt?.toISOString() ?? null,
      verifiedAt: company.verifiedAt?.toISOString() ?? null,
      completeness: completenessOf({
        ...company,
        _count: { products: company._count.products },
      }),
      productsByStatus: counts,
      enquiryCount: company._count.enquiries,
      updatedAt: company.updatedAt.toISOString(),
    };
  }

  private notFound() {
    return new AppException(
      ERROR_CODES.COMPANY_NOT_FOUND,
      'Company not found.',
      HttpStatus.NOT_FOUND,
    );
  }
}

const ACTION_VERB = { approve: 'Approved', reject: 'Rejected', suspend: 'Suspended' } as const;
const BADGE_LABEL = {
  isVerified: 'Verified badge',
  gstVerified: 'GST-verified badge',
  isPremium: 'Premium',
} as const;

@AdminController('admin')
@Controller('admin/companies')
export class AdminCompaniesController {
  constructor(private readonly companies: AdminCompaniesService) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminCompanies',
    summary: 'Sellers: every company in any status, with owner and badges',
  })
  @ApiZodQuery(adminCompanyQuerySchema)
  @ApiOkEnvelope(
    { name: 'AdminCompanyRowList', schema: z.array(adminCompanyRowSchema) },
    { paginated: true },
  )
  async list(
    @Query(new ZodValidationPipe(adminCompanyQuerySchema)) query: AdminCompanyQuery,
  ): Promise<Envelope<AdminCompanyRow[]>> {
    const page = resolvePage(query);
    const result = await this.companies.list(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getAdminCompany', summary: 'One company, every field unmasked' })
  @ApiOkEnvelope({ name: 'AdminCompanyDetail', schema: adminCompanyDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'COMPANY_NOT_FOUND' })
  detail(@Param('id') id: string): Promise<AdminCompanyDetail> {
    return this.companies.detail(id);
  }

  @Post(':id/moderate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'moderateAdminCompany',
    summary: 'Approve, reject or suspend a seller',
    description:
      '`approve` publishes a pending company, or reinstates a rejected or suspended one. `reject` (pending only) and `suspend` (approved only) need a `reason`, which the seller sees. The seller is notified by email and in-app.',
  })
  @ApiZodBody('ModerateCompanyInput', moderateCompanySchema)
  @ApiOkEnvelope({ name: 'AdminCompanyDetail', schema: adminCompanyDetailSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 404, description: 'COMPANY_NOT_FOUND' },
    { status: 409, description: 'INVALID_STATUS_TRANSITION' },
  )
  moderate(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderateCompanySchema)) body: Moderate,
  ): Promise<AdminCompanyDetail> {
    return this.companies.moderate(admin, id, body);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateAdminCompany',
    summary: 'Set the Verified, GST-verified and Premium badges',
  })
  @ApiZodBody('UpdateAdminCompanyInput', updateAdminCompanySchema)
  @ApiOkEnvelope({ name: 'AdminCompanyDetail', schema: adminCompanyDetailSchema })
  @ApiErrorResponses(
    { status: 404, description: 'COMPANY_NOT_FOUND' },
    { status: 409, description: 'GSTIN_REQUIRED' },
  )
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAdminCompanySchema)) body: UpdateBadges,
  ): Promise<AdminCompanyDetail> {
    return this.companies.updateBadges(admin, id, body);
  }
}
