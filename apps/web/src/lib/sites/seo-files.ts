/* robots.txt and sitemap.xml for seller sites (ADR-0017). Pure, so they are unit-tested. */

/** Live sites invite crawling and point at their sitemap; anything else is closed to crawlers. */
export function siteRobots(origin: string | null): string {
  if (!origin) return 'User-agent: *\nDisallow: /\n';
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export interface SitemapInput {
  origin: string;
  updatedAt: string;
  categories: { slug: string }[];
  products: { slug: string; updatedAt: string }[];
  gallery: boolean;
}

export function siteSitemap(input: SitemapInput): string {
  const { origin, updatedAt } = input;
  const urls: { loc: string; lastmod: string; priority: string }[] = [
    { loc: `${origin}/`, lastmod: updatedAt, priority: '1.0' },
    { loc: `${origin}/products`, lastmod: updatedAt, priority: '0.9' },
    ...input.categories.map((c) => ({
      loc: `${origin}/products?category=${encodeURIComponent(c.slug)}`,
      lastmod: updatedAt,
      priority: '0.7',
    })),
    ...input.products.map((p) => ({
      loc: `${origin}/products/${encodeURIComponent(p.slug)}`,
      lastmod: p.updatedAt,
      priority: '0.8',
    })),
    { loc: `${origin}/about`, lastmod: updatedAt, priority: '0.6' },
    { loc: `${origin}/contact`, lastmod: updatedAt, priority: '0.6' },
    ...(input.gallery ? [{ loc: `${origin}/gallery`, lastmod: updatedAt, priority: '0.4' }] : []),
  ];
  const body = urls
    .map(
      (u) =>
        `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${u.lastmod.slice(0, 10)}</lastmod><priority>${u.priority}</priority></url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
