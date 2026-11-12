import { describe, expect, it } from 'vitest';
import {
  contrast,
  isKnownTemplate,
  normalizeHost,
  parseThemeConfig,
  siteColorVars,
  siteEnquirySchema,
  subdomainOf,
  subdomainSchema,
  updateSiteSchema,
} from './sites';

describe('hosts', () => {
  it('normalises hosts and rejects junk', () => {
    expect(normalizeHost('Acme.Digimart360.com:443')).toBe('acme.digimart360.com');
    expect(normalizeHost('www.acme.in.')).toBe('www.acme.in');
    expect(normalizeHost('localhost')).toBeNull();
    expect(normalizeHost('evil host.com')).toBeNull();
    expect(normalizeHost('a..b.com')).toBeNull();
    expect(normalizeHost('')).toBeNull();
  });

  it('finds the seller subdomain under the root domain only', () => {
    expect(subdomainOf('acme.digimart360.com', 'digimart360.com')).toBe('acme');
    expect(subdomainOf('acme.localhost', 'localhost')).toBe('acme');
    expect(subdomainOf('a.b.digimart360.com', 'digimart360.com')).toBeNull();
    expect(subdomainOf('www.digimart360.com', 'digimart360.com')).toBeNull();
    expect(subdomainOf('api.digimart360.com', 'digimart360.com')).toBeNull();
    expect(subdomainOf('acme.com', 'digimart360.com')).toBeNull();
    expect(subdomainOf('xdigimart360.com', 'digimart360.com')).toBeNull();
  });
});

describe('theme config', () => {
  it('fills every default from an empty or broken config', () => {
    const empty = parseThemeConfig(null);
    expect(empty).toMatchObject({
      template: 'classic-industrial',
      version: 'v1',
      sections: ['hero', 'about', 'featured', 'categories', 'certificates', 'contact'],
      gallery: true,
      contact: { showPhone: true, showEmail: true, showAddress: true },
    });
    expect(parseThemeConfig({ colors: { primary: 'red' } })).toEqual(empty);
  });

  it('applies the company template columns and falls back to v1 for unknown versions', () => {
    expect(parseThemeConfig({}, { template: 'export-pro', version: 'v9' })).toMatchObject({
      template: 'export-pro',
      version: 'v1',
    });
  });
});

describe('site colours', () => {
  it('keeps text colours readable whatever the seller picks', () => {
    for (const primary of ['#ffd400', '#7fdbff', '#009a5e', '#111111']) {
      const vars = siteColorVars({ primary, accent: '#ff9900' });
      expect(contrast(vars['--color-brand-strong']!, '#e8eef1')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--color-accent-strong']!, '#e8eef1')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--color-brand-strong']!, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    }
    expect(siteColorVars({ primary: '#111111', accent: '#111111' })['--color-brand-strong']).toBe(
      '#111111',
    );
  });
});

describe('site enquiry', () => {
  it('uses the marketplace enquiry rules, including the honeypot', () => {
    const base = {
      host: 'acme.digimart360.com',
      name: 'Priya Shah',
      email: 'PRIYA@example.com',
      message: 'Please quote for 500 units.',
    };
    expect(siteEnquirySchema.parse(base).email).toBe('priya@example.com');
    expect(siteEnquirySchema.safeParse({ ...base, website: 'http://spam' }).success).toBe(false);
    expect(siteEnquirySchema.safeParse({ ...base, message: 'hi' }).success).toBe(false);
  });
});

describe('theme images', () => {
  it('only accepts Cloudinary uploads', () => {
    const banner = { headline: 'Brass décor' };
    expect(
      parseThemeConfig({
        heroBanners: [{ ...banner, image: 'https://res.cloudinary.com/demo/image/upload/a.jpg' }],
      }).heroBanners,
    ).toHaveLength(1);
    expect(
      parseThemeConfig({ heroBanners: [{ ...banner, image: 'https://evil.example/a.jpg' }] })
        .heroBanners,
    ).toEqual([]);
  });
});

describe('updateSiteSchema', () => {
  it('keeps omitted fields omitted instead of refilling defaults', () => {
    expect(updateSiteSchema.parse({ tagline: 'Hello' })).toEqual({ tagline: 'Hello' });
    expect(updateSiteSchema.parse({})).toEqual({});
  });

  it('allows clearing the tagline and validates values', () => {
    expect(updateSiteSchema.parse({ tagline: null, gaId: null })).toEqual({
      tagline: null,
      gaId: null,
    });
    expect(updateSiteSchema.safeParse({ colors: { primary: 'red' } }).success).toBe(false);
    expect(updateSiteSchema.safeParse({ template: 'nope' }).success).toBe(false);
  });

  it('normalises and checks subdomains', () => {
    expect(updateSiteSchema.parse({ subdomain: ' AcmeIndustries ' }).subdomain).toBe(
      'acmeindustries',
    );
    for (const bad of ['ab', 'www', '-acme', 'acme-', 'ac me', 'a.b.c']) {
      expect(subdomainSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('knows template versions', () => {
    expect(isKnownTemplate('export-pro', 'v1')).toBe(true);
    expect(isKnownTemplate('export-pro', 'v9')).toBe(false);
    expect(isKnownTemplate('nope', 'v1')).toBe(false);
  });
});
