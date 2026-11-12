import type { ProductDetail } from '../catalog';
import { productJsonLd } from '../seo';
import type { SiteContent } from './data';

/* Structured data for seller sites: URLs point at the site itself, never the marketplace. */

export function siteOrganizationJsonLd(site: SiteContent, origin: string) {
  const c = site.contact;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.profile.name,
    url: `${origin}/`,
    logo: site.profile.logo?.full,
    description: site.theme.seo.description ?? site.theme.tagline ?? undefined,
    foundingDate: site.profile.yearEstablished ? String(site.profile.yearEstablished) : undefined,
    telephone: c.phone ?? undefined,
    email: c.email ?? undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: c.address ?? undefined,
      addressLocality: site.profile.city,
      addressRegion: site.profile.state,
      addressCountry: site.profile.country === 'India' ? 'IN' : site.profile.country,
    },
    sameAs: Object.values(site.theme.social).filter(Boolean),
  };
}

export function siteProductJsonLd(product: ProductDetail, site: SiteContent, origin: string) {
  const base = productJsonLd(product);
  const url = `${origin}/products/${product.slug}`;
  return {
    ...base,
    url,
    offers: base.offers
      ? {
          ...base.offers,
          url,
          seller: { '@type': 'Organization', name: site.profile.name, url: `${origin}/` },
        }
      : undefined,
  };
}

export function siteBreadcrumbJsonLd(origin: string, items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${origin}${item.path}`,
    })),
  };
}
