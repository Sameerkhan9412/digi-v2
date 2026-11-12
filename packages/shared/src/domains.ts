import { z } from 'zod';

/*
 * Custom domains for seller sites (ADR-0019): what a seller types, the DNS records they are
 * asked to add, and the status shown in the editor. Shared by the API, worker and web app.
 */

export const DOMAIN_RULES = {
  /** Lowest plan tier that can connect its own domain (2 = Gold). */
  MIN_TIER: 2,
  /** The worker keeps checking DNS automatically for this long after the domain is connected. */
  AUTO_CHECK_HOURS: 72,
  /** TXT record name prefix: `_digimart-verify.<domain>`. */
  TXT_PREFIX: '_digimart-verify',
  /** TXT record value prefix: `digimart-verify=<token>`. */
  TXT_VALUE_PREFIX: 'digimart-verify=',
} as const;

/** Second-level labels under a two-letter country code (acme.co.in), so those are not "apex". */
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'nic', 'res', 'ind']);

/** True for a bare registrable domain (acme.in, acme.co.in). Those cannot hold a CNAME record. */
export function isApexDomain(domain: string): boolean {
  const labels = domain.split('.');
  if (labels.length === 2) return true;
  return (
    labels.length === 3 &&
    labels[2]!.length === 2 &&
    SECOND_LEVEL.has(labels[1]!) &&
    labels[0] !== 'www'
  );
}

/** What a seller types: a bare domain such as www.acme.in. A pasted URL is reduced to its host. */
export const customDomainSchema = z
  .string()
  .trim()
  .min(1, 'Enter your domain, for example www.yourcompany.com.')
  .max(253)
  .transform((value) =>
    value
      .toLowerCase()
      .replace(/^[a-z]+:\/\//, '')
      .replace(/[/?#].*$/, ''),
  )
  .refine(
    (host) =>
      host.length <= 253 &&
      /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) &&
      !/^\d+(\.\d+){3}$/.test(host),
    'Enter a domain name such as www.yourcompany.com.',
  )
  .refine((host) => /\.[a-z]{2,}$/.test(host), 'The domain must end in a name like .com or .in.');

export const connectDomainSchema = z.object({ domain: customDomainSchema });
export type ConnectDomainInput = z.input<typeof connectDomainSchema>;

/** The TXT record that proves the seller controls the domain. */
export function verificationRecord(domain: string, token: string) {
  return {
    name: `${DOMAIN_RULES.TXT_PREFIX}.${domain}`,
    value: `${DOMAIN_RULES.TXT_VALUE_PREFIX}${token}`,
  };
}

export const DOMAIN_STATUSES = ['PENDING', 'VERIFIED'] as const;

/** Where a connected domain stands, and exactly what to add at the seller's DNS provider. */
export const domainStatusSchema = z.object({
  domain: z.string(),
  status: z.enum(DOMAIN_STATUSES),
  /** Point the domain here (CNAME). Not possible on a bare domain: see `isApex`. */
  cnameTarget: z.string(),
  /** For bare domains, an A record to this address, when the platform has a fixed one. */
  serverIp: z.string().nullable(),
  isApex: z.boolean(),
  txt: z.object({ name: z.string(), value: z.string() }),
  requestedAt: z.iso.datetime(),
  verifiedAt: z.iso.datetime().nullable(),
  checkedAt: z.iso.datetime().nullable(),
  /** Why the last check failed, in plain words. */
  error: z.string().nullable(),
  /** Automatic checks run until this time; after it the seller can still press "Check now". */
  autoCheckUntil: z.iso.datetime().nullable(),
});
export type DomainStatus = z.output<typeof domainStatusSchema>;
