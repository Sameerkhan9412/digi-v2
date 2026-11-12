import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type EnquiryCreated,
  normalizeHost,
  parseThemeConfig,
  type SiteContent,
  type SiteResolution,
  type SiteState,
  SITE_RULES,
  type siteEnquirySchema,
  subdomainOf,
} from '@digimart/shared';
import { CompanyStatus, LeadSource, type Prisma, ProductStatus, SiteStatus } from '@prisma/client';
import { type z } from 'zod';
import { AppException } from '../common/errors/app.exception';
import { toImage, toImageOrNull } from '../common/media/images';
import { type ApiEnv, ENV } from '../config/env';
import { EnquiriesService } from '../leads/enquiries.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ReviewsService } from '../reviews/reviews.service';

const MISS = 'miss';
const cacheKey = (host: string) => `site:host:v1:${host}`;
const MAX_SITEMAP_PRODUCTS = 5000;

const resolveSelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  planTier: true,
  siteStatus: true,
  subdomain: true,
  customDomain: true,
  domainVerifiedAt: true,
  themeId: true,
  themeVersion: true,
  themeConfig: true,
} as const;

type ResolveRow = Prisma.CompanyGetPayload<{ select: typeof resolveSelect }>;

/**
 * Seller sites (ADR-0017). Resolves a request host to a company and serves the company's own
 * marketplace data shaped for the site templates; there is no separate site content.
 */
@Injectable()
export class SitesService {
  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly reviews: ReviewsService,
    private readonly enquiries: EnquiriesService,
  ) {}

  /** Which company owns `rawHost`, and whether its site is live. Cached in Redis for 5 minutes. */
  async resolve(rawHost: string): Promise<SiteResolution> {
    const host = normalizeHost(rawHost);
    if (!host) throw this.notFound();
    const cached = await this.redis.client.get(cacheKey(host)).catch(() => null);
    if (cached === MISS) throw this.notFound();
    if (cached) return JSON.parse(cached) as SiteResolution;

    const resolution = await this.lookup(host);
    await this.redis.client
      .set(
        cacheKey(host),
        resolution ? JSON.stringify(resolution) : MISS,
        'EX',
        resolution ? SITE_RULES.RESOLVE_TTL_SECONDS : SITE_RULES.MISS_TTL_SECONDS,
      )
      .catch(() => undefined);
    if (!resolution) throw this.notFound();
    return resolution;
  }

  /** Drops cached resolutions for a company's hosts (after site, domain or plan changes). */
  async forget(company: { subdomain: string | null; customDomain: string | null }): Promise<void> {
    const hosts = [
      company.subdomain ? `${company.subdomain}.${this.env.SITES_ROOT_DOMAIN}` : null,
      company.customDomain,
      company.customDomain?.startsWith('www.')
        ? company.customDomain.slice(4)
        : company.customDomain
          ? `www.${company.customDomain}`
          : null,
    ].filter((h): h is string => Boolean(h));
    if (hosts.length) await this.redis.client.del(...hosts.map(cacheKey)).catch(() => undefined);
  }

  private async lookup(host: string): Promise<SiteResolution | null> {
    const subdomain = subdomainOf(host, this.env.SITES_ROOT_DOMAIN);
    // A custom domain also answers on its bare or www. twin, then redirects to the canonical one.
    const twin = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
    const company = await this.prisma.company.findFirst({
      where: subdomain
        ? { subdomain }
        : { customDomain: { in: [host, twin] }, domainVerifiedAt: { not: null } },
      select: resolveSelect,
    });
    if (!company) return null;

    return this.toResolution(company);
  }

  /** A resolution for a company row; null while it has no subdomain to be served on. */
  toResolution(company: ResolveRow): SiteResolution | null {
    const theme = parseThemeConfig(company.themeConfig, {
      template: company.themeId,
      version: company.themeVersion,
    });
    const canonicalHost =
      company.customDomain && company.domainVerifiedAt
        ? company.customDomain
        : company.subdomain
          ? `${company.subdomain}.${this.env.SITES_ROOT_DOMAIN}`
          : null;
    if (!canonicalHost) return null;
    return {
      canonicalHost,
      state: this.state(company),
      company: { id: company.id, slug: company.slug, name: company.name },
      template: theme.template,
      version: theme.version,
      poweredBy: company.planTier < SITE_RULES.NO_BRANDING_TIER,
    };
  }

  state(company: { status: CompanyStatus; siteStatus: SiteStatus; planTier: number }): SiteState {
    if (company.status !== CompanyStatus.APPROVED) return 'SUSPENDED';
    if (company.siteStatus !== SiteStatus.PUBLISHED) return 'UNPUBLISHED';
    if (company.planTier < SITE_RULES.MIN_TIER) return 'PLAN_EXPIRED';
    return 'LIVE';
  }

  /** Everything a template renders, for a live site only. */
  async content(rawHost: string): Promise<SiteContent> {
    return this.buildContent(await this.live(rawHost));
  }

  /**
   * Content for a site in any state: the owner's preview in the editor. The caller must have
   * checked ownership; visitors only ever get `content()`.
   */
  async previewContent(companyId: string): Promise<SiteContent> {
    const company = await this.prisma.company.findUniqueOrThrow({
      where: { id: companyId },
      select: resolveSelect,
    });
    // Before a subdomain is chosen the preview still renders, under a placeholder address.
    const resolution =
      this.toResolution(company) ?? this.toResolution({ ...company, subdomain: 'preview' });
    if (!resolution) throw this.notFound();
    return this.buildContent(resolution);
  }

  private async buildContent(site: SiteResolution): Promise<SiteContent> {
    const company = await this.prisma.company.findUniqueOrThrow({
      where: { id: site.company.id },
      select: {
        name: true,
        logo: true,
        banner: true,
        about: true,
        businessType: true,
        yearEstablished: true,
        employeeCount: true,
        annualTurnover: true,
        gstNumber: true,
        gstVerified: true,
        iecCode: true,
        isVerified: true,
        isExporter: true,
        exportCountries: true,
        city: true,
        state: true,
        country: true,
        createdAt: true,
        updatedAt: true,
        responseRate: true,
        contactPerson: true,
        phone: true,
        email: true,
        address: true,
        pincode: true,
        website: true,
        themeId: true,
        themeVersion: true,
        themeConfig: true,
      },
    });
    const theme = parseThemeConfig(company.themeConfig, {
      template: company.themeId,
      version: company.themeVersion,
    });
    const live = { companyId: site.company.id, status: ProductStatus.ACTIVE };

    const [featured, groups, slugs, rating, galleryProducts] = await Promise.all([
      this.prisma.product.findMany({
        where: live,
        orderBy: [{ isFeatured: 'desc' }, { views: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        select: {
          id: true,
          name: true,
          slug: true,
          priceMin: true,
          priceMax: true,
          priceUnit: true,
          moq: true,
          moqUnit: true,
          isService: true,
          category: { select: { name: true, slug: true } },
          images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } },
        },
      }),
      this.prisma.product.groupBy({ by: ['categoryId'], where: live, _count: { _all: true } }),
      this.prisma.product.findMany({
        where: live,
        orderBy: { updatedAt: 'desc' },
        take: MAX_SITEMAP_PRODUCTS,
        select: { slug: true, updatedAt: true },
      }),
      this.reviews.companySummary(site.company.id),
      theme.gallery
        ? this.prisma.productImage.findMany({
            where: { product: live },
            orderBy: [{ product: { views: 'desc' } }, { sortOrder: 'asc' }],
            take: 40,
            select: { url: true, alt: true, product: { select: { name: true } } },
          })
        : Promise.resolve([]),
    ]);
    const categories = await this.prisma.category.findMany({
      where: { id: { in: groups.map((g) => g.categoryId) } },
      select: { id: true, name: true, slug: true },
    });
    const counts = new Map(groups.map((g) => [g.categoryId, g._count._all]));

    const address = [company.address, company.city, company.state, company.pincode]
      .filter(Boolean)
      .join(', ');

    const banner = toImageOrNull(company.banner, `${company.name} banner`);
    const hero = theme.heroBanners.length
      ? theme.heroBanners.map((slide, index) => ({
          id: `hero-${index}`,
          title: slide.headline,
          subtitle: slide.subtitle ?? null,
          image: toImage(slide.image, slide.headline),
          mobileImage: null,
          ctaLabel: slide.ctaLabel ?? null,
          ctaHref: slide.ctaHref ?? null,
        }))
      : banner
        ? [
            {
              id: 'hero-0',
              title: company.name,
              subtitle: theme.tagline ?? null,
              image: banner,
              mobileImage: null,
              ctaLabel: 'View our products',
              ctaHref: '/products',
            },
          ]
        : [];

    return {
      ...site,
      theme,
      hero,
      profile: {
        name: company.name,
        logo: toImageOrNull(company.logo, `${company.name} logo`),
        banner,
        about: company.about,
        businessType: company.businessType,
        yearEstablished: company.yearEstablished,
        employeeCount: company.employeeCount,
        annualTurnover: company.annualTurnover,
        gstNumber: company.gstNumber,
        gstVerified: company.gstVerified,
        iecCode: company.iecCode,
        isVerified: company.isVerified,
        isExporter: company.isExporter,
        exportCountries: company.exportCountries,
        city: company.city,
        state: company.state,
        country: company.country,
        memberSince: company.createdAt.getFullYear(),
        responseRate: company.responseRate,
        rating: { average: rating.count ? rating.average : null, count: rating.count },
      },
      contact: {
        person: company.contactPerson,
        phone: theme.contact.showPhone ? company.phone : null,
        email: theme.contact.showEmail ? company.email : null,
        address: theme.contact.showAddress ? address || null : null,
        website: company.website,
      },
      categories: categories
        .map((c) => ({ name: c.name, slug: c.slug, count: counts.get(c.id) ?? 0 }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      featured: featured.map((p) => {
        const image = p.images[0];
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          image: image ? toImageOrNull(image.url, image.alt ?? p.name) : null,
          priceMin: p.priceMin?.toNumber() ?? null,
          priceMax: p.priceMax?.toNumber() ?? null,
          priceUnit: p.priceUnit,
          moq: p.moq,
          moqUnit: p.moqUnit,
          isService: p.isService,
          category: p.category,
        };
      }),
      productCount: groups.reduce((sum, g) => sum + g._count._all, 0),
      gallery: theme.gallery
        ? [
            ...theme.galleryImages.map((g) => ({
              image: toImage(g.image, g.caption ?? company.name),
              caption: g.caption ?? null,
            })),
            ...galleryProducts.map((g) => ({
              image: toImage(g.url, g.alt ?? g.product.name),
              caption: g.product.name,
            })),
          ]
        : [],
      productSlugs: slugs.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt.toISOString() })),
      updatedAt: company.updatedAt.toISOString(),
    };
  }

  /** The contact or product form on a seller's site: a normal Enquiry tagged source=WEBSITE. */
  async enquire(input: z.output<typeof siteEnquirySchema>): Promise<EnquiryCreated> {
    const site = await this.live(input.host);
    const { host: _host, productId, ...fields } = input;
    return this.enquiries.create(
      productId ? { ...fields, productId } : { ...fields, companySlug: site.company.slug },
      undefined,
      { source: LeadSource.WEBSITE, companyId: site.company.id, siteHost: site.canonicalHost },
    );
  }

  private async live(rawHost: string): Promise<SiteResolution> {
    const site = await this.resolve(rawHost);
    if (site.state !== 'LIVE') {
      throw new AppException(
        ERROR_CODES.SITE_NOT_LIVE,
        'This site is not live.',
        HttpStatus.NOT_FOUND,
      );
    }
    return site;
  }

  private notFound(): AppException {
    return new AppException(
      ERROR_CODES.SITE_NOT_FOUND,
      'No Digimart 360 site is connected to this address.',
      HttpStatus.NOT_FOUND,
    );
  }
}
