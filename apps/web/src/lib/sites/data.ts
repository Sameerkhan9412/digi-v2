import type { Schemas } from '@digimart/api-client';
import { cache } from 'react';
import { serverApi } from '../api';
import { ApiUnavailableError, getCompanyProducts, getProduct } from '../catalog';
import { getServerEnv } from '../env';
import { siteOrigin } from './hosts';

/*
 * Server-side data for seller sites (ADR-0017). Everything comes from the company's
 * marketplace data through the API; nothing is entered twice. Cached for 5 minutes and tagged
 * per host so a future theme editor can revalidate a site at once.
 */

export type SiteResolution = Schemas['SiteResolution'];
export type SiteContent = Schemas['SiteContent'];
export type SiteProduct = SiteContent['featured'][number];

const FIVE_MINUTES = 300;
const tags = (host: string) => ['sites', `site:${host}`];

/** The site on `host`, or null when no site is connected to it. */
export const getSite = cache(async (host: string): Promise<SiteResolution | null> => {
  const result = await serverApi({ next: { revalidate: FIVE_MINUTES, tags: tags(host) } }).GET(
    '/api/v1/sites/resolve',
    { params: { query: { host } } },
  );
  if (result.data) return result.data.data;
  if (result.response.status === 404) return null;
  throw new ApiUnavailableError(result.response.status);
});

/** Content of a live site; null when the site is missing or not live. */
export const getSiteContent = cache(async (host: string): Promise<SiteContent | null> => {
  const result = await serverApi({ next: { revalidate: FIVE_MINUTES, tags: tags(host) } }).GET(
    '/api/v1/sites/content',
    { params: { query: { host } } },
  );
  if (result.data) return result.data.data;
  if (result.response.status === 404) return null;
  throw new ApiUnavailableError(result.response.status);
});

/** Live site content or null, for pages (the layout renders the placeholder). */
export async function liveSite(rawHost: string): Promise<SiteContent | null> {
  const host = decodeURIComponent(rawHost);
  const site = await getSite(host);
  if (!site || site.state !== 'LIVE') return null;
  return getSiteContent(host);
}

/** One of this site's products; null if it does not exist or belongs to another seller. */
export async function getSiteProduct(site: SiteContent, slug: string) {
  const product = await getProduct(slug);
  return product && product.company.slug === site.company.slug ? product : null;
}

export function getSiteProducts(site: SiteContent, query: { category?: string; page?: number }) {
  return getCompanyProducts(site.company.slug, {
    category: query.category,
    page: query.page,
    limit: 24,
    sort: 'newest',
  });
}

/** Absolute origin of a site, e.g. https://www.acme.in or http://acme.localhost:3000. */
export function originOf(site: { canonicalHost: string }): string {
  return siteOrigin(site.canonicalHost, getServerEnv().NEXT_PUBLIC_SITE_URL);
}

/** The marketplace profile of a company (the placeholder links there). */
export function marketplaceProfileUrl(slug: string): string {
  return `${getServerEnv().NEXT_PUBLIC_SITE_URL}/company/${slug}`;
}
