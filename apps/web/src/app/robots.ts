import type { MetadataRoute } from 'next';
import { getServerEnv } from '@/lib/env';
import { absoluteUrl } from '@/lib/seo';

// Reads APP_ENV and the site URL, which only exist at runtime (not in the Docker or CI build).
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const production = getServerEnv().APP_ENV === 'production';
  return {
    // Staging and development are never indexed.
    rules: production
      ? [
          {
            userAgent: '*',
            allow: '/',
            disallow: [
              '/api/',
              '/login',
              '/signup',
              '/account/',
              '/buyer/',
              '/seller/',
              '/admin/',
              '/messages',
              '/search',
            ],
          },
        ]
      : [{ userAgent: '*', disallow: '/' }],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
