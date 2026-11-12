'use server';

import { revalidateTag } from 'next/cache';
import { getSellerSite } from '../seller';

/**
 * After the editor saves, drops the web app's cached copy of the seller's site so visitors see
 * the change at once instead of after the 5-minute cache. The host comes from the signed-in
 * seller's own site, never from the caller, so nobody can purge another seller's cache.
 */
export async function revalidateMySite(): Promise<void> {
  const site = await getSellerSite();
  if (!site) return;
  const hosts = new Set<string>();
  if (site.host) hosts.add(site.host);
  if (site.subdomain) hosts.add(`${site.subdomain}.${site.rootDomain}`);
  if (site.customDomain) hosts.add(site.customDomain);
  for (const host of hosts) revalidateTag(`site:${host}`);
}
