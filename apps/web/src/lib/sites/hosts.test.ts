import { describe, expect, it } from 'vitest';
import { classifyHost, siteOrigin, sitePath } from './hosts';

const prod = { siteUrl: 'https://digimart360.com', rootDomain: 'digimart360.com' };
const dev = { siteUrl: 'http://localhost:3000', rootDomain: 'localhost' };

describe('classifyHost', () => {
  it.each([
    ['digimart360.com', prod],
    ['www.digimart360.com', prod],
    ['DIGIMART360.COM:443', prod],
    ['localhost:3000', dev],
    ['127.0.0.1:3000', dev],
    ['web:3000', prod],
    ['[::1]:3000', dev],
    [null, prod],
    ['bad host!.com', prod],
  ])('treats %s as the marketplace', (host, config) => {
    expect(classifyHost(host, config)).toEqual({ kind: 'main' });
  });

  it.each([
    ['acme.digimart360.com', prod, 'acme.digimart360.com'],
    ['www.AcmeIndustries.in', prod, 'www.acmeindustries.in'],
    ['keralaspice.localhost:3000', dev, 'keralaspice.localhost'],
  ])('treats %s as a seller site', (raw, config, host) => {
    expect(classifyHost(raw, config)).toEqual({ kind: 'site', host });
  });

  it('uses the staging marketplace host as main too', () => {
    const staging = {
      siteUrl: 'https://staging.digimart360.com',
      rootDomain: 'staging.digimart360.com',
    };
    expect(classifyHost('staging.digimart360.com', staging)).toEqual({ kind: 'main' });
    expect(classifyHost('acme.staging.digimart360.com', staging)).toEqual({
      kind: 'site',
      host: 'acme.staging.digimart360.com',
    });
  });
});

describe('site URLs', () => {
  it('keeps the protocol and the development port', () => {
    expect(siteOrigin('keralaspice.localhost', 'http://localhost:3000')).toBe(
      'http://keralaspice.localhost:3000',
    );
    expect(siteOrigin('www.acme.in', 'https://digimart360.com')).toBe('https://www.acme.in');
  });

  it('rewrites to the internal /_sites tree', () => {
    expect(sitePath('acme.in', '/')).toBe('/_sites/acme.in');
    expect(sitePath('acme.in', '/products/brass-lamp')).toBe('/_sites/acme.in/products/brass-lamp');
  });
});
