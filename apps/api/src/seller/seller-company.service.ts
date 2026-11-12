import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type createCompanySchema,
  ERROR_CODES,
  type OnboardingResult,
  profileCompleteness,
  type SellerCompany,
  slugify,
  type updateCompanySchema,
} from '@digimart/shared';
import { CompanyStatus, Prisma, ProductStatus, Role } from '@prisma/client';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { TokenService } from '../auth/token.service';
import { AppException } from '../common/errors/app.exception';
import { toImageOrNull } from '../common/media/images';
import { MediaService } from '../media/media.service';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';

type CreateCompany = z.output<typeof createCompanySchema>;
type UpdateCompany = z.output<typeof updateCompanySchema>;

export const sellerCompanySelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  statusReason: true,
  isVerified: true,
  gstVerified: true,
  isPremium: true,
  logo: true,
  banner: true,
  about: true,
  businessType: true,
  yearEstablished: true,
  employeeCount: true,
  annualTurnover: true,
  gstNumber: true,
  panNumber: true,
  iecCode: true,
  isExporter: true,
  exportCountries: true,
  contactPerson: true,
  email: true,
  phone: true,
  website: true,
  address: true,
  city: true,
  state: true,
  country: true,
  pincode: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { products: { where: { status: ProductStatus.ACTIVE } } } },
} satisfies Prisma.CompanySelect;

type CompanyRecord = Prisma.CompanyGetPayload<{ select: typeof sellerCompanySelect }>;

export function completenessOf(company: CompanyRecord) {
  return profileCompleteness({ ...company, products: company._count.products });
}

function toSellerCompany(company: CompanyRecord): SellerCompany {
  const { _count, createdAt, updatedAt, logo, banner, ...rest } = company;
  void _count;
  return {
    ...rest,
    logo: toImageOrNull(logo, `${company.name} logo`),
    banner: toImageOrNull(banner, `${company.name} banner`),
    completeness: completenessOf(company),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

const isUniqueViolation = (error: unknown, field?: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  (!field || JSON.stringify(error.meta?.target ?? '').includes(field));

/**
 * Seller onboarding and the seller's own company profile (ADR-0010). New companies start
 * PENDING: sellers can use every seller tool at once, but the company and its products appear
 * in the marketplace only after an admin approves it (Phase 2).
 */
@Injectable()
export class SellerCompanyService {
  private readonly logger = new Logger(SellerCompanyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly media: MediaService,
    private readonly notifications: NotificationService,
  ) {}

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

  async get(user: AuthUser): Promise<SellerCompany> {
    return toSellerCompany(await this.load(this.requireCompany(user)));
  }

  async onboard(user: AuthUser, input: CreateCompany): Promise<OnboardingResult> {
    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        email: true,
        role: true,
        phone: true,
        name: true,
        company: { select: { id: true } },
      },
    });
    if (!account) {
      throw new AppException(
        ERROR_CODES.UNAUTHENTICATED,
        'Sign in again.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (account.company) throw this.alreadyExists();

    const role = account.role === Role.ADMIN ? Role.ADMIN : Role.SELLER;
    const data = {
      ...input,
      exportCountries: input.isExporter ? input.exportCountries : [],
      email: input.email ?? account.email,
      phone: input.phone ?? account.phone,
      contactPerson: input.contactPerson ?? account.name,
    };

    let company: CompanyRecord | undefined;
    for (let attempt = 0; attempt < 3 && !company; attempt += 1) {
      const slug = await this.freeSlug(input.name, input.city, attempt > 0);
      try {
        company = await this.prisma.$transaction(async (tx) => {
          const created = await tx.company.create({
            data: { ...data, slug, ownerId: user.id },
            select: sellerCompanySelect,
          });
          await tx.user.update({
            where: { id: user.id },
            data: { role, ...(account.phone ? {} : { phone: data.phone }) },
          });
          return created;
        });
      } catch (error) {
        if (isUniqueViolation(error, 'ownerId')) throw this.alreadyExists();
        if (!isUniqueViolation(error, 'slug')) throw error;
      }
    }
    if (!company) throw new Error('Could not allocate a company slug');

    this.logger.log({ userId: user.id, companyId: company.id }, 'Seller onboarded');
    await this.notifications.notify({
      userId: user.id,
      type: 'ACCOUNT',
      title: 'Welcome to Digimart 360 for sellers',
      body: `${company.name} is under review. Meanwhile, add products and reply to buy leads. Your profile goes live once it is approved.`,
      link: '/seller',
      ctaLabel: 'Open seller dashboard',
    });

    const access = this.tokens.signAccessToken({ id: user.id, role, companyId: company.id });
    return {
      company: toSellerCompany(company),
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
    };
  }

  async update(user: AuthUser, input: UpdateCompany): Promise<SellerCompany> {
    const companyId = this.requireCompany(user);
    const current = await this.load(companyId);

    for (const field of ['logo', 'banner'] as const) {
      const image = input[field];
      if (image && image.url !== current[field] && !this.media.isOwnedUpload(user, image)) {
        throw new AppException(
          ERROR_CODES.MEDIA_FORBIDDEN,
          'Upload the image through Digimart 360 first.',
          HttpStatus.FORBIDDEN,
        );
      }
    }

    const { logo, banner, ...fields } = input;
    const data: Prisma.CompanyUpdateInput = { ...fields };
    if (logo !== undefined) data.logo = logo?.url ?? null;
    if (banner !== undefined) data.banner = banner?.url ?? null;
    const exporter = input.isExporter ?? current.isExporter;
    if (!exporter) data.exportCountries = [];
    // A changed GSTIN has not been verified (verification is an admin action, Phase 2).
    if (input.gstNumber !== undefined && input.gstNumber !== current.gstNumber) {
      data.gstVerified = false;
    }
    // A rejected application goes back to the review queue once the seller edits it.
    if (current.status === CompanyStatus.REJECTED) data.status = CompanyStatus.PENDING;

    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data,
      select: sellerCompanySelect,
    });

    // Replaced or removed images: delete our own uploads in the background.
    const stale = (['logo', 'banner'] as const)
      .filter((field) => current[field] && current[field] !== updated[field])
      .map((field) => this.media.publicIdFromUrl(current[field]!));
    await this.media.cleanup(stale);

    return toSellerCompany(updated);
  }

  private async load(companyId: string): Promise<CompanyRecord> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: sellerCompanySelect,
    });
    if (!company) {
      throw new AppException(
        ERROR_CODES.COMPANY_NOT_FOUND,
        'Company not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return company;
  }

  /** "acme-industries", then "acme-industries-pune", then a random suffix. */
  private async freeSlug(name: string, city: string, forceRandom: boolean): Promise<string> {
    const base = slugify(name, 60) || 'company';
    const suffix = () => randomBytes(3).toString('hex');
    if (forceRandom) return `${base}-${suffix()}`;
    const candidates = [base, `${base}-${slugify(city, 20)}`.replace(/-$/, '')];
    const taken = await this.prisma.company.findMany({
      where: { slug: { in: candidates } },
      select: { slug: true },
    });
    const takenSet = new Set(taken.map((row) => row.slug));
    return candidates.find((slug) => !takenSet.has(slug)) ?? `${base}-${suffix()}`;
  }

  private alreadyExists() {
    return new AppException(
      ERROR_CODES.COMPANY_ALREADY_EXISTS,
      'You already have a company. Edit it from your seller dashboard.',
      HttpStatus.CONFLICT,
    );
  }
}
