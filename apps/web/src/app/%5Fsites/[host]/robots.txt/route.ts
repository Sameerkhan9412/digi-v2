import { getSite, originOf } from '@/lib/sites/data';
import { siteRobots } from '@/lib/sites/seo-files';

/** robots.txt for a seller site: crawlable when live, closed otherwise (ADR-0017). */
export async function GET(_request: Request, { params }: { params: Promise<{ host: string }> }) {
  const site = await getSite(decodeURIComponent((await params).host));
  const body = siteRobots(site?.state === 'LIVE' ? originOf(site) : null);
  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
}
