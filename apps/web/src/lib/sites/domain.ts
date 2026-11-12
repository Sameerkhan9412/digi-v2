import { isApexDomain } from '@digimart/shared';

/*
 * Helpers for the custom-domain panel (ADR-0019). DNS providers differ: some want the full
 * record name, others only the part before your domain. We show both.
 */

/** Number of labels in the registrable domain: acme.in is 2, acme.co.in is 3. */
function registrableLabels(domain: string): number {
  const labels = domain.split('.');
  if (labels.length < 3) return labels.length;
  return isApexDomain(labels.slice(-3).join('.')) ? 3 : 2;
}

/**
 * The record name relative to the seller's zone: for www.acme.in, "www" (CNAME) or
 * "_digimart-verify.www" (TXT with `prefix`); for the bare acme.in, "@" or "_digimart-verify".
 */
export function relativeName(domain: string, prefix?: string): string {
  const labels = domain.split('.');
  const own = labels.slice(0, labels.length - registrableLabels(domain));
  const parts = [...(prefix ? [prefix] : []), ...own];
  return parts.length ? parts.join('.') : '@';
}
