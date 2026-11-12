import { APP_NAME } from '@digimart/shared';
import type { CompanyProfile, ProductDetail } from './catalog';

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

export function absoluteUrl(path: string): string {
  return `${siteUrl()}${path.startsWith('/') ? path : `/${path}`}`;
}

/** "<" plus the U+2028 / U+2029 line separators, built from char codes so no raw separators sit in source. */
const UNSAFE_IN_SCRIPT = new RegExp(
  `[<${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`,
  'g',
);

/** Serialises JSON-LD safely inside <script>: "<" cannot close the tag. */
export function jsonLdString(data: unknown): string {
  const escape = (code: number) =>
    `${String.fromCharCode(92)}u${code.toString(16).padStart(4, '0')}`;
  return JSON.stringify(data).replace(UNSAFE_IN_SCRIPT, (char) => escape(char.charCodeAt(0)));
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function productJsonLd(product: ProductDetail) {
  const url = absoluteUrl(`/product/${product.slug}`);
  const hasPrice = product.priceMin !== null || product.priceMax !== null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url,
    image: product.images.map((image) => image.full),
    description: product.description ?? undefined,
    sku: product.id,
    brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
    category: product.category.name,
    offers: hasPrice
      ? {
          '@type': 'AggregateOffer',
          priceCurrency: 'INR',
          lowPrice: product.priceMin ?? product.priceMax,
          highPrice: product.priceMax ?? product.priceMin,
          availability: 'https://schema.org/InStock',
          url,
          seller: {
            '@type': 'Organization',
            name: product.company.name,
            url: absoluteUrl(`/company/${product.company.slug}`),
          },
        }
      : undefined,
    aggregateRating:
      product.rating.count > 0
        ? {
            '@type': 'AggregateRating',
            ratingValue: product.rating.average,
            reviewCount: product.rating.count,
            bestRating: 5,
            worstRating: 1,
          }
        : undefined,
  };
}

export function organizationJsonLd(company: CompanyProfile) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: company.name,
    url: absoluteUrl(`/company/${company.slug}`),
    logo: company.logo?.full,
    description: company.about ?? undefined,
    foundingDate: company.yearEstablished ? String(company.yearEstablished) : undefined,
    numberOfEmployees: company.employeeCount ?? undefined,
    taxID: company.gstNumber ?? undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: company.address ?? undefined,
      addressLocality: company.city,
      addressRegion: company.state,
      postalCode: company.pincode ?? undefined,
      addressCountry: company.country === 'India' ? 'IN' : company.country,
    },
    aggregateRating:
      company.rating.count > 0
        ? {
            '@type': 'AggregateRating',
            ratingValue: company.rating.average,
            reviewCount: company.rating.count,
            bestRating: 5,
            worstRating: 1,
          }
        : undefined,
  };
}

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: APP_NAME,
    url: siteUrl(),
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${siteUrl()}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}
