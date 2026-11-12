import { liveSite, originOf } from '@/lib/sites/data';
import { siteSitemap } from '@/lib/sites/seo-files';

/** sitemap.xml for a seller site: its own pages, categories and products (ADR-0017). */
export async function GET(_request: Request, { params }: { params: Promise<{ host: string }> }) {
  const site = await liveSite((await params).host);
  if (!site) return new Response('Not found', { status: 404 });
  const body = siteSitemap({
    origin: originOf(site),
    updatedAt: site.updatedAt,
    categories: site.categories,
    products: site.productSlugs,
    gallery: site.theme.gallery && site.gallery.length > 0,
  });
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
}
