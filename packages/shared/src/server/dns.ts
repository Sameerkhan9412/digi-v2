import { promises as nodeDns } from 'node:dns';
import { verificationRecord } from '../domains';

/** The slice of node:dns used here, so tests can supply a fake resolver. */
export interface DnsResolver {
  resolveTxt(name: string): Promise<string[][]>;
  resolve4(name: string): Promise<string[]>;
}

export interface DomainDnsResult {
  /** The TXT record proves the seller controls the domain. */
  verified: boolean;
  /** The domain already resolves to the same addresses as our target (informational). */
  routed: boolean;
  /** Plain-language reason when not verified. */
  error: string | null;
}

const MISSING = new Set(['ENOTFOUND', 'ENODATA', 'ENOENT', 'ESERVFAIL', 'EBADRESP', 'ETIMEOUT']);

async function lookup<T>(call: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code && MISSING.has(code)) return fallback;
    throw error;
  }
}

/**
 * Checks a custom domain's DNS: ownership by TXT record (`_digimart-verify.<domain>`), and, for
 * information, whether the domain already points at `target`. Ownership alone marks a domain
 * verified; routing problems (for example a proxied record) are reported, not blocking, because
 * the certificate step simply fails until traffic reaches us.
 */
export async function checkDomainDns(input: {
  domain: string;
  token: string;
  target: string;
  resolver?: DnsResolver;
}): Promise<DomainDnsResult> {
  const resolver = input.resolver ?? nodeDns;
  const record = verificationRecord(input.domain, input.token);

  const txt = await lookup(() => resolver.resolveTxt(record.name), [] as string[][]);
  const values = txt.map((chunks) => chunks.join('').trim());
  const verified = values.includes(record.value);

  let routed = false;
  if (verified) {
    const [mine, ours] = await Promise.all([
      lookup(() => resolver.resolve4(input.domain), [] as string[]),
      lookup(() => resolver.resolve4(input.target), [] as string[]),
    ]);
    routed = mine.length > 0 && mine.some((ip) => ours.includes(ip));
  }

  if (verified) return { verified, routed, error: null };
  return {
    verified,
    routed,
    error: values.some((v) => v.startsWith('digimart-verify='))
      ? `A TXT record exists at ${record.name} but its value does not match. Copy the value exactly, with no extra spaces or quotes.`
      : `We could not find the TXT record at ${record.name} yet. New DNS records can take from a few minutes to a few hours to appear.`,
  };
}
