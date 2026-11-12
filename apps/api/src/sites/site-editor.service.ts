import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DOMAIN_RULES,
  ERROR_CODES,
  isKnownTemplate,
  latestVersion,
  parseThemeConfig,
  type SellerSite,
  SITE_RULES,
  type SiteBlocker,
  SITE_TEMPLATES,
  type SiteTemplateId,
  subdomainSchema,
  type ThemeConfig,
  type UpdateSiteInput,
} from '@digimart/shared';
import { CompanyStatus, Prisma, SiteStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { DomainService } from './domain.service';
import { SitesService } from './sites.service';

const editorSelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  planTier: true,
  planName: true,
  siteStatus: true,
  subdomain: true,
  customDomain: true,
  domainVerifiedAt: true,
  domainToken: true,
  domainRequestedAt: true,
  domainCheckedAt: true,
  domainError: true,
  themeId: true,
  themeVersion: true,
  themeConfig: true,
} as const;
type EditorRow = Prisma.CompanyGetPayload<{ select: typeof editorSelect }>;

const BLOCKER_MESSAGES: Record<SiteBlocker, string> = {
  COMPANY_NOT_APPROVED: 'Your company profile must be approved before your website can go live.',
  PLAN_REQUIRED: 'Websites need a Silver plan or above. Upgrade your plan to publish.',
  SUBDOMAIN_REQUIRED: 'Choose your website address first.',
};

/**
 * The seller's "My Website" editor (ADR-0018): reads and saves the theme, claims a subdomain,
 * publishes and unpublishes. Visitors are served by SitesService; every change here drops the
 * cached host resolution, so the API side reflects it at once.
 */
@Injectable()
export class SiteEditorService {
  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly prisma: PrismaService,
    private readonly sites: SitesService,
    private readonly domains: DomainService,
  ) {}

  async get(companyId: string): Promise<SellerSite> {
    return this.view(await this.row(companyId));
  }

  async update(companyId: string, input: UpdateSiteInput): Promise<SellerSite> {
    const row = await this.row(companyId);
    const { subdomain, ...changes } = input;

    const stored = parseThemeConfig(row.themeConfig, {
      template: row.themeId,
      version: row.themeVersion,
    });
    const theme = this.merge(stored, changes);

    const data: Prisma.CompanyUpdateInput = {
      themeId: theme.template,
      themeVersion: theme.version,
      themeConfig: theme,
    };
    if (subdomain && subdomain !== row.subdomain) {
      if (row.siteStatus === SiteStatus.PUBLISHED) {
        throw new AppException(
          ERROR_CODES.SUBDOMAIN_LOCKED,
          'Unpublish your website before changing its address.',
          HttpStatus.CONFLICT,
        );
      }
      data.subdomain = subdomain;
    }

    try {
      const updated = await this.prisma.company.update({
        where: { id: companyId },
        data,
        select: editorSelect,
      });
      await this.sites.forget(row);
      await this.sites.forget(updated);
      return this.view(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException(
          ERROR_CODES.SUBDOMAIN_TAKEN,
          'That address is already taken. Try another.',
          HttpStatus.CONFLICT,
          [{ path: 'subdomain', message: 'That address is already taken.' }],
        );
      }
      throw error;
    }
  }

  async publish(companyId: string): Promise<SellerSite> {
    const row = await this.row(companyId);
    const [first] = this.blockers(row);
    if (first) {
      throw new AppException(
        ERROR_CODES.SITE_CANNOT_PUBLISH,
        BLOCKER_MESSAGES[first],
        HttpStatus.CONFLICT,
      );
    }
    return this.setStatus(row, SiteStatus.PUBLISHED);
  }

  async unpublish(companyId: string): Promise<SellerSite> {
    return this.setStatus(await this.row(companyId), SiteStatus.UNPUBLISHED);
  }

  private async setStatus(row: EditorRow, siteStatus: SiteStatus): Promise<SellerSite> {
    const updated = await this.prisma.company.update({
      where: { id: row.id },
      data: { siteStatus },
      select: editorSelect,
    });
    await this.sites.forget(updated);
    return this.view(updated);
  }

  /** Merges the changes into the saved theme; null clears the optional text fields. */
  private merge(stored: ThemeConfig, changes: Omit<UpdateSiteInput, 'subdomain'>): ThemeConfig {
    const { tagline, gaId, ...rest } = changes;
    const next: ThemeConfig = { ...stored };
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined) (next as Record<string, unknown>)[key] = value;
    }
    if (tagline !== undefined) next.tagline = tagline ?? undefined;
    if (gaId !== undefined) next.gaId = gaId ?? undefined;

    // A new template without an explicit version starts on its latest one.
    if (changes.template && changes.template !== stored.template && !changes.version) {
      next.version = latestVersion(changes.template);
    }
    if (!isKnownTemplate(next.template, next.version)) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Unknown template version.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'version', message: 'This template has no such version.' }],
      );
    }
    next.sections = [...new Set(next.sections)];
    return next;
  }

  private blockers(row: EditorRow): SiteBlocker[] {
    const blockers: SiteBlocker[] = [];
    if (row.status !== CompanyStatus.APPROVED) blockers.push('COMPANY_NOT_APPROVED');
    if (row.planTier < SITE_RULES.MIN_TIER) blockers.push('PLAN_REQUIRED');
    if (!row.subdomain) blockers.push('SUBDOMAIN_REQUIRED');
    return blockers;
  }

  private view(row: EditorRow): SellerSite {
    const theme = parseThemeConfig(row.themeConfig, {
      template: row.themeId,
      version: row.themeVersion,
    });
    const blockers = this.blockers(row);
    const resolution = this.sites.toResolution(row);
    const suggestion = subdomainSchema.safeParse(row.slug.slice(0, 40).replace(/-+$/, ''));
    return {
      status: row.siteStatus,
      state: this.sites.state(row),
      subdomain: row.subdomain,
      host: resolution?.canonicalHost ?? null,
      customDomain: row.customDomain,
      domainVerified: Boolean(row.domainVerifiedAt),
      domain: this.domains.status(row),
      canConnectDomain: row.planTier >= DOMAIN_RULES.MIN_TIER,
      domainMinTier: DOMAIN_RULES.MIN_TIER,
      suggestedSubdomain: suggestion.success ? suggestion.data : null,
      rootDomain: this.env.SITES_ROOT_DOMAIN,
      planName: row.planName,
      planTier: row.planTier,
      minTier: SITE_RULES.MIN_TIER,
      poweredBy: row.planTier < SITE_RULES.NO_BRANDING_TIER,
      theme,
      canPublish: blockers.length === 0,
      blockers: blockers.map((code) => ({ code, message: BLOCKER_MESSAGES[code] })),
      templates: (Object.keys(SITE_TEMPLATES) as SiteTemplateId[]).map((id) => ({
        id,
        label: SITE_TEMPLATES[id].label,
        description: SITE_TEMPLATES[id].description,
        versions: [...SITE_TEMPLATES[id].versions],
      })),
    };
  }

  private async row(companyId: string): Promise<EditorRow> {
    if (!companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Create your company profile first.',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.prisma.company.findUniqueOrThrow({
      where: { id: companyId },
      select: editorSelect,
    });
  }
}
