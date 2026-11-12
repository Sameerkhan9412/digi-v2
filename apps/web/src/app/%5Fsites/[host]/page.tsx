import { JsonLd } from '@/components/seo/json-ld';
import { SiteHome } from '@/components/sites/home';
import { liveSite, originOf } from '@/lib/sites/data';
import { siteOrganizationJsonLd } from '@/lib/sites/seo';

interface Props {
  params: Promise<{ host: string }>;
}

/** Site home: the theme's sections in the seller's chosen order. */
export default async function SiteHomePage({ params }: Props) {
  const site = await liveSite((await params).host);
  if (!site) return null; // the layout shows the placeholder
  return (
    <>
      <JsonLd data={siteOrganizationJsonLd(site, originOf(site))} />
      <SiteHome site={site} />
    </>
  );
}
