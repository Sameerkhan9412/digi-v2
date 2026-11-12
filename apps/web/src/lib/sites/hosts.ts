import { normalizeHost } from '@digimart/shared';

/*
 * Host routing for seller sites (ADR-0017). Pure functions, shared by the middleware and the
 * site pages, so the rules are unit-tested in one place.
 */

export type HostKind =
  /** The marketplace itself (or an internal / IP address such as a health check). */
  | { kind: 'main' }
  /** Any other host: a seller subdomain or custom domain. */
  | { kind: 'site'; host: string };

export interface HostConfig {
  /** NEXT_PUBLIC_SITE_URL, e.g. https://digimart360.com. */
  siteUrl: string;
  /** SITES_ROOT_DOMAIN, e.g. digimart360.com (localhost in development). */
  rootDomain: string;
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export function classifyHost(rawHost: string | null, config: HostConfig): HostKind {
  const raw = (rawHost ?? '').trim().toLowerCase();
  const bare = raw.startsWith('[') ? raw : raw.replace(/:\d+$/, '');
  const mainHost = new URL(config.siteUrl).hostname.toLowerCase();
  const root = config.rootDomain.toLowerCase();
  const mains = new Set([mainHost, `www.${mainHost}`, root, `www.${root}`, 'localhost']);
  // No host, IPs, single-label container names ("web") and the marketplace hosts.
  if (!bare || mains.has(bare) || IPV4.test(bare) || bare.startsWith('[') || !bare.includes('.'))
    return { kind: 'main' };
  const host = normalizeHost(bare);
  return host ? { kind: 'site', host } : { kind: 'main' };
}

/**
 * Origin a site is served from: the marketplace's protocol, and its port in development
 * (http://keralaspice.localhost:3000), so canonical URLs and sitemaps are absolute and correct.
 */
export function siteOrigin(canonicalHost: string, siteUrl: string): string {
  const url = new URL(siteUrl);
  return `${url.protocol}//${canonicalHost}${url.port ? `:${url.port}` : ''}`;
}

/** The internal path a site request is rewritten to. */
export function sitePath(host: string, pathname: string): string {
  return `/_sites/${host}${pathname === '/' ? '' : pathname}`;
}
