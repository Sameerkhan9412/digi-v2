import { describe, expect, it } from 'vitest';
import {
  enquireHref,
  requirementHref,
  locationText,
  moqText,
  priceText,
  timeAgo,
  yearsSince,
} from './format';
import { filtersHref, hasActiveFilters, parseFilters } from './search-params';
import { breadcrumbJsonLd, jsonLdString } from './seo';

describe('parseFilters', () => {
  it('keeps valid params and drops junk', () => {
    const f = parseFilters({
      q: '  basmati rice ',
      type: 'companies',
      city: 'Karnal',
      businessType: 'MANUFACTURER',
      verified: 'true',
      exporter: 'yes',
      sort: 'name',
      page: '3',
    });
    expect(f).toMatchObject({
      type: 'companies',
      q: 'basmati rice',
      city: 'Karnal',
      businessType: 'MANUFACTURER',
      verified: true,
      sort: 'name',
      page: 3,
    });
    expect(f.exporter).toBeUndefined();
  });

  it('falls back to safe defaults', () => {
    const f = parseFilters({
      type: 'hack',
      sort: 'DROP TABLE',
      page: '-4',
      businessType: 'X',
      priceMin: 'abc',
    });
    expect(f).toMatchObject({ type: 'products', sort: 'relevance', page: 1 });
    expect(f.businessType).toBeUndefined();
    expect(f.priceMin).toBeUndefined();
  });

  it('swaps an inverted price range', () => {
    expect(parseFilters({ priceMin: '900', priceMax: '100' })).toMatchObject({
      priceMin: 100,
      priceMax: 900,
    });
  });

  it('uses per-type sort defaults', () => {
    expect(parseFilters({ type: 'buy-leads' }).sort).toBe('newest');
    expect(parseFilters({ type: 'companies', sort: 'price_asc' }).sort).toBe('relevance');
  });
});

describe('filtersHref', () => {
  it('omits defaults and empty values', () => {
    expect(
      filtersHref('/search', { type: 'products', q: 'rice', sort: 'relevance', page: 1 }),
    ).toBe('/search?q=rice');
    expect(
      filtersHref('/search', {
        type: 'companies',
        q: 'rice',
        verified: true,
        sort: 'newest',
        page: 2,
      }),
    ).toBe('/search?q=rice&type=companies&verified=true&sort=newest&page=2');
  });

  it('can drop keys, e.g. page when a filter changes', () => {
    expect(
      filtersHref(
        '/category/spices',
        { type: 'products', city: 'Kochi', page: 4, sort: 'relevance' },
        ['page'],
      ),
    ).toBe('/category/spices?city=Kochi');
  });

  it('detects active filters', () => {
    expect(hasActiveFilters(parseFilters({ q: 'x' }))).toBe(false);
    expect(hasActiveFilters(parseFilters({ verified: 'true' }))).toBe(true);
  });
});

describe('format', () => {
  it('formats prices, MOQ and locations', () => {
    expect(priceText({ priceMin: 500, priceMax: 1200, priceUnit: 'Kg' })).toBe(
      '₹500 – ₹1,200 / Kg',
    );
    expect(priceText({ priceMin: null, priceMax: null, priceUnit: 'Kg' })).toBeNull();
    expect(moqText({ moq: 10000, moqUnit: 'Piece' })).toBe('10,000 Piece');
    expect(locationText({ city: 'Surat', state: 'Gujarat' })).toBe('Surat, Gujarat');
    expect(locationText({})).toBe('India');
  });

  it('describes relative time and years in business', () => {
    const now = Date.parse('2026-11-09T12:00:00Z');
    expect(timeAgo('2026-11-09T09:00:00Z', now)).toBe('3 hours ago');
    expect(timeAgo('2026-11-08T12:00:00Z', now)).toBe('yesterday');
    expect(yearsSince(1998, new Date(2026, 5, 1))).toBe(28);
  });

  it('builds the enquiry and requirement links', () => {
    expect(enquireHref({ slug: 'green-cardamom-kochi' })).toBe(
      '/product/green-cardamom-kochi?enquire=1',
    );
    expect(requirementHref({ product: 'Green Cardamom', category: 'spices', unit: null })).toBe(
      '/post-requirement?product=Green+Cardamom&category=spices',
    );
    expect(requirementHref({})).toBe('/post-requirement');
  });
});

describe('JSON-LD', () => {
  it('cannot break out of the script tag', () => {
    expect(jsonLdString({ name: '</script><script>alert(1)</script>' })).not.toContain('</script>');
  });

  it('builds breadcrumb lists with absolute URLs', () => {
    const ld = breadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Spices', path: '/category/spices' },
    ]);
    expect(ld.itemListElement[1]).toMatchObject({
      position: 2,
      name: 'Spices',
      item: 'http://localhost:3000/category/spices',
    });
  });
});
