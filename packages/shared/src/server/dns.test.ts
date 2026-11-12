import { describe, expect, it } from 'vitest';
import { checkDomainDns, type DnsResolver } from './dns';

const notFound = () => Object.assign(new Error('nope'), { code: 'ENOTFOUND' });

function resolver(txt: string[][] | 'missing', a: Record<string, string[]> = {}): DnsResolver {
  return {
    resolveTxt: () => (txt === 'missing' ? Promise.reject(notFound()) : Promise.resolve(txt)),
    resolve4: (name) => (a[name] ? Promise.resolve(a[name]) : Promise.reject(notFound())),
  };
}

const input = { domain: 'www.acme.in', token: 'tok123', target: 'sites.digimart360.com' };

describe('checkDomainDns', () => {
  it('verifies when the TXT record matches, including split chunks', async () => {
    const result = await checkDomainDns({
      ...input,
      resolver: resolver([['other'], ['digimart-verify=', 'tok123']], {
        'www.acme.in': ['1.2.3.4'],
        'sites.digimart360.com': ['1.2.3.4'],
      }),
    });
    expect(result).toEqual({ verified: true, routed: true, error: null });
  });

  it('verifies ownership even when traffic does not reach us yet', async () => {
    const result = await checkDomainDns({
      ...input,
      resolver: resolver([['digimart-verify=tok123']], { 'www.acme.in': ['9.9.9.9'] }),
    });
    expect(result).toMatchObject({ verified: true, routed: false, error: null });
  });

  it('explains a missing record', async () => {
    const result = await checkDomainDns({ ...input, resolver: resolver('missing') });
    expect(result.verified).toBe(false);
    expect(result.error).toContain('_digimart-verify.www.acme.in');
    expect(result.error).toContain('could not find');
  });

  it('explains a wrong value', async () => {
    const result = await checkDomainDns({
      ...input,
      resolver: resolver([['digimart-verify=WRONG']]),
    });
    expect(result.verified).toBe(false);
    expect(result.error).toContain('does not match');
  });

  it('lets unexpected resolver failures surface', async () => {
    const broken: DnsResolver = {
      resolveTxt: () =>
        Promise.reject(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' })),
      resolve4: () => Promise.resolve([]),
    };
    await expect(checkDomainDns({ ...input, resolver: broken })).rejects.toThrow('refused');
  });
});
