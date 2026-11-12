import { siteColorVars } from '@digimart/shared';
import type { Metadata } from 'next';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { businessType, siteNav } from '@/components/sites/blocks';
import { SitePlaceholder } from '@/components/sites/placeholder';
import { getTemplate } from '@/components/sites/registry';
import { getServerEnv } from '@/lib/env';
import { getSite, getSiteContent, marketplaceProfileUrl, originOf } from '@/lib/sites/data';

/*
 * Seller websites (ADR-0017). Middleware rewrites every request on a seller host to
 * /_sites/<host>/..., so this layout renders the seller's template instead of the marketplace.
 */

interface Props {
  params: Promise<{ host: string }>;
  children: ReactNode;
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const host = decodeURIComponent((await params).host);
  const site = await getSite(host);
  if (!site || site.state !== 'LIVE') {
    return {
      title: { absolute: site ? site.company.name : 'Website not available' },
      robots: { index: false, follow: false },
    };
  }
  const content = await getSiteContent(host);
  if (!content) return { robots: { index: false } };
  const { profile, theme } = content;
  const description =
    theme.seo.description ??
    theme.tagline ??
    `${profile.name}: ${businessType(profile.businessType)} in ${profile.city}, ${profile.state}.`;
  const image = content.hero[0]?.image.full ?? profile.banner?.full ?? profile.logo?.full;
  return {
    metadataBase: new URL(originOf(content)),
    title: { default: theme.seo.title ?? profile.name, template: `%s | ${profile.name}` },
    description,
    applicationName: profile.name,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      siteName: profile.name,
      locale: 'en_IN',
      description,
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: { card: image ? 'summary_large_image' : 'summary' },
    ...(profile.logo ? { icons: { icon: profile.logo.thumb, apple: profile.logo.thumb } } : {}),
    robots: { index: true, follow: true },
  };
}

export default async function SellerSiteLayout({ params, children }: Props) {
  const host = decodeURIComponent((await params).host);
  const site = await getSite(host);
  const marketplaceUrl = getServerEnv().NEXT_PUBLIC_SITE_URL;

  if (!site || site.state !== 'LIVE') {
    return (
      <SitePlaceholder
        site={site}
        host={host}
        marketplaceUrl={marketplaceUrl}
        profileUrl={
          site && site.state !== 'SUSPENDED' ? marketplaceProfileUrl(site.company.slug) : null
        }
      />
    );
  }
  const content = await getSiteContent(host);
  if (!content) {
    return (
      <SitePlaceholder site={site} host={host} marketplaceUrl={marketplaceUrl} profileUrl={null} />
    );
  }

  const template = getTemplate(content.template, content.version);
  const { Shell } = template;
  const gaId = content.theme.gaId;
  return (
    <div className={template.rootClass} style={siteColorVars(content.theme.colors)}>
      <Shell site={content} nav={siteNav(content)}>
        {children}
      </Shell>
      {gaId ? (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            strategy="afterInteractive"
          />
          <Script id="ga" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`}
          </Script>
        </>
      ) : null}
    </div>
  );
}
