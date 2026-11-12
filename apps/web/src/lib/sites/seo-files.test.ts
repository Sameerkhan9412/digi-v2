import { describe, expect, it } from 'vitest';
import { siteRobots, siteSitemap } from './seo-files';

describe('site robots.txt', () => {
  it('points live sites at their own sitemap and closes the rest', () => {
    expect(siteRobots('https://www.acme.in')).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://www.acme.in/sitemap.xml\n',
    );
    expect(siteRobots(null)).toBe('User-agent: *\nDisallow: /\n');
  });
});

describe('site sitemap.xml', () => {
  it('lists pages, categories and products on the site origin, escaped', () => {
    const xml = siteSitemap({
      origin: 'https://www.acme.in',
      updatedAt: '2026-11-14T10:00:00.000Z',
      categories: [{ slug: 'brass-lamps' }],
      products: [{ slug: 'brass-diya-set', updatedAt: '2026-11-01T00:00:00.000Z' }],
      gallery: false,
    });
    expect(xml).toContain('<loc>https://www.acme.in/</loc><lastmod>2026-11-14</lastmod>');
    expect(xml).toContain('<loc>https://www.acme.in/products?category=brass-lamps</loc>');
    expect(xml).toContain(
      '<loc>https://www.acme.in/products/brass-diya-set</loc><lastmod>2026-11-01</lastmod>',
    );
    expect(xml).not.toContain('/gallery');
    expect(xml).not.toContain('digimart360');
    expect(
      siteSitemap({
        origin: 'https://a.in',
        updatedAt: '2026-01-01',
        categories: [{ slug: 'a&b' }],
        products: [],
        gallery: true,
      }),
    ).toContain('category=a%26b');
  });
});
