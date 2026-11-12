import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DOMAIN_RULES,
  type DomainStatus,
  ERROR_CODES,
  isApexDomain,
  normalizeHost,
  subdomainOf,
  verificationRecord,
} from '@digimart/shared';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { DomainProvider } from './domain-provider';
import { SitesService } from './sites.service';

export const domainSelect = {
  id: true,
  planTier: true,
  customDomain: true,
  domainVerifiedAt: true,
  domainToken: true,
  domainRequestedAt: true,
  domainCheckedAt: true,
  domainError: true,
  subdomain: true,
} as const;
export type DomainRow = Prisma.CompanyGetPayload<{ select: typeof domainSelect }>;

const HOUR_MS = 3_600_000;

/**
 * Connecting a seller's own domain (ADR-0019): the seller adds a TXT record to prove ownership
 * and a CNAME (or A record) to send visitors to us; a worker job and a "Check now" button verify
 * the TXT record; Caddy then issues the certificate on the first visit.
 */
@Injectable()
export class DomainService {
  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly prisma: PrismaService,
    private readonly provider: DomainProvider,
    private readonly sites: SitesService,
  ) {}

  /** The seller's connected domain and the records to add; null when none is connected. */
  status(row: DomainRow): DomainStatus | null {
    if (!row.customDomain || !row.domainToken || !row.domainRequestedAt) return null;
    const verified = Boolean(row.domainVerifiedAt);
    return {
      domain: row.customDomain,
      status: verified ? 'VERIFIED' : 'PENDING',
      cnameTarget: this.provider.cnameTarget(),
      serverIp: this.provider.serverIp(),
      isApex: isApexDomain(row.customDomain),
      txt: verificationRecord(row.customDomain, row.domainToken),
      requestedAt: row.domainRequestedAt.toISOString(),
      verifiedAt: row.domainVerifiedAt?.toISOString() ?? null,
      checkedAt: row.domainCheckedAt?.toISOString() ?? null,
      error: verified ? null : row.domainError,
      autoCheckUntil: verified
        ? null
        : new Date(
            row.domainRequestedAt.getTime() + DOMAIN_RULES.AUTO_CHECK_HOURS * HOUR_MS,
          ).toISOString(),
    };
  }

  async connect(companyId: string, domain: string): Promise<DomainRow> {
    const row = await this.row(companyId);
    if (row.planTier < DOMAIN_RULES.MIN_TIER) {
      throw new AppException(
        ERROR_CODES.DOMAIN_PLAN_REQUIRED,
        'Connecting your own domain needs a Gold plan or above.',
        HttpStatus.FORBIDDEN,
      );
    }
    this.assertAllowed(domain);

    // Re-entering the same domain keeps its token, so records already added stay valid.
    if (row.customDomain === domain) return row;

    const twin = domain.startsWith('www.') ? domain.slice(4) : `www.${domain}`;
    const clash = await this.prisma.company.findFirst({
      where: { id: { not: companyId }, customDomain: { in: [domain, twin] } },
      select: { id: true },
    });
    if (clash) throw this.taken();

    try {
      const updated = await this.prisma.company.update({
        where: { id: companyId },
        data: {
          customDomain: domain,
          domainVerifiedAt: null,
          domainToken: randomBytes(16).toString('hex'),
          domainRequestedAt: new Date(),
          domainCheckedAt: null,
          domainError: null,
        },
        select: domainSelect,
      });
      await this.sites.forget(row);
      await this.sites.forget(updated);
      if (row.customDomain) await this.provider.release(row.customDomain);
      return updated;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw this.taken();
      }
      throw error;
    }
  }

  /** Checks DNS now ("Check now"). A verified domain is made live over HTTPS. */
  async verify(companyId: string): Promise<DomainRow> {
    const row = await this.row(companyId);
    if (!row.customDomain || !row.domainToken) throw this.notConnected();
    if (row.domainVerifiedAt) return row;

    const result = await this.provider.check({ domain: row.customDomain, token: row.domainToken });
    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        domainCheckedAt: new Date(),
        domainError: result.error,
        ...(result.verified ? { domainVerifiedAt: new Date() } : {}),
      },
      select: domainSelect,
    });
    if (result.verified) {
      await this.provider.activate(row.customDomain);
      await this.sites.forget(updated);
    }
    return updated;
  }

  async remove(companyId: string): Promise<DomainRow> {
    const row = await this.row(companyId);
    if (!row.customDomain) return row;
    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        customDomain: null,
        domainVerifiedAt: null,
        domainToken: null,
        domainRequestedAt: null,
        domainCheckedAt: null,
        domainError: null,
      },
      select: domainSelect,
    });
    await this.sites.forget(row);
    await this.provider.release(row.customDomain);
    return updated;
  }

  /**
   * Caddy's "ask" (ADR-0019): may a certificate be issued for this host? Yes for a verified
   * custom domain (and its www/bare twin) and for an existing seller subdomain; no for anything
   * else, so strangers cannot make the server request certificates for arbitrary names.
   */
  async certificateAllowed(rawHost: string): Promise<boolean> {
    const host = normalizeHost(rawHost);
    if (!host) return false;
    const subdomain = subdomainOf(host, this.env.SITES_ROOT_DOMAIN);
    if (subdomain) {
      return (await this.prisma.company.count({ where: { subdomain } })) > 0;
    }
    const twin = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
    return (
      (await this.prisma.company.count({
        where: { customDomain: { in: [host, twin] }, domainVerifiedAt: { not: null } },
      })) > 0
    );
  }

  /** Platform domains cannot be claimed: the marketplace, its subdomains and the CNAME target. */
  private assertAllowed(domain: string): void {
    const root = this.env.SITES_ROOT_DOMAIN;
    const reserved = [root, this.provider.cnameTarget()];
    if (
      reserved.some((r) => domain === r || domain.endsWith(`.${r}`)) ||
      domain.endsWith('.localhost')
    ) {
      throw new AppException(
        ERROR_CODES.DOMAIN_RESERVED,
        'That address belongs to Digimart 360. Enter a domain you own.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'domain', message: 'Enter a domain you own.' }],
      );
    }
  }

  private taken(): AppException {
    return new AppException(
      ERROR_CODES.DOMAIN_TAKEN,
      'This domain is already connected to another website.',
      HttpStatus.CONFLICT,
      [{ path: 'domain', message: 'This domain is already connected to another website.' }],
    );
  }

  private notConnected(): AppException {
    return new AppException(
      ERROR_CODES.DOMAIN_NOT_CONNECTED,
      'Connect a domain first.',
      HttpStatus.CONFLICT,
    );
  }

  private async row(companyId: string): Promise<DomainRow> {
    if (!companyId) {
      throw new AppException(
        ERROR_CODES.COMPANY_REQUIRED,
        'Create your company profile first.',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.prisma.company.findUniqueOrThrow({
      where: { id: companyId },
      select: domainSelect,
    });
  }
}
