import { siteColorVars } from '@digimart/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { siteNav } from '@/components/sites/blocks';
import { SiteHome } from '@/components/sites/home';
import { getTemplate } from '@/components/sites/registry';
import { getSellerSitePreview } from '@/lib/seller';

export const metadata: Metadata = {
  title: 'Website preview',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * The seller's saved site, rendered with their template inside the editor's preview frame. It
 * works before the site is published. The links are switched off (`inert`): the preview shows
 * the home page, and the other pages can be tried once the site is live.
 */
export default async function WebsitePreviewPage() {
  const site = await getSellerSitePreview();
  if (!site) notFound();
  const template = getTemplate(site.template, site.version);
  const { Shell } = template;
  return (
    <div
      inert
      aria-label="Website preview"
      className={template.rootClass}
      style={siteColorVars(site.theme.colors)}
    >
      <Shell site={site} nav={siteNav(site)}>
        <SiteHome site={site} />
      </Shell>
    </div>
  );
}
