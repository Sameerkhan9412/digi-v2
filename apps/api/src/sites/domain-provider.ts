import { Inject, Injectable } from '@nestjs/common';
import { checkDomainDns, type DomainDnsResult } from '@digimart/shared/server';
import { type ApiEnv, ENV } from '../config/env';

/**
 * Everything the platform needs from "the thing that gets a seller's domain onto HTTPS"
 * (ADR-0019). Today that is Caddy with on-demand TLS; Vercel Domains or Cloudflare for SaaS
 * would be another implementation of this class, with nothing else in the API changing.
 */
export abstract class DomainProvider {
  abstract readonly name: string;
  /** Where sellers point their domain (CNAME). */
  abstract cnameTarget(): string;
  /** Fixed IPv4 for bare domains (A record), when the platform has one. */
  abstract serverIp(): string | null;
  /** Checks the seller's DNS: ownership (TXT) and, for information, routing. */
  abstract check(input: { domain: string; token: string }): Promise<DomainDnsResult>;
  /** A domain was verified: make it servable over HTTPS. */
  abstract activate(domain: string): Promise<void>;
  /** A domain was removed or replaced. */
  abstract release(domain: string): Promise<void>;
}

/**
 * Caddy on-demand TLS. Caddy asks `GET /sites/tls-allowed?domain=` before it obtains a
 * certificate for a new host, and the API only says yes for verified custom domains and
 * existing seller subdomains. So activating and releasing need no call: the answer to that
 * question changes when the database does, and the certificate is issued on the first visit.
 */
@Injectable()
export class CaddyDomainProvider extends DomainProvider {
  readonly name = 'caddy';

  constructor(@Inject(ENV) private readonly env: ApiEnv) {
    super();
  }

  cnameTarget(): string {
    return this.env.SITES_CNAME_TARGET ?? `sites.${this.env.SITES_ROOT_DOMAIN}`;
  }

  serverIp(): string | null {
    return this.env.SITES_SERVER_IP ?? null;
  }

  check(input: { domain: string; token: string }): Promise<DomainDnsResult> {
    return checkDomainDns({ ...input, target: this.cnameTarget() });
  }

  activate(): Promise<void> {
    return Promise.resolve();
  }

  release(): Promise<void> {
    return Promise.resolve();
  }
}
