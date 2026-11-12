import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteEditor } from '@/components/seller/site-editor/site-editor';
import { getServerEnv } from '@/lib/env';
import { getSellerSite } from '@/lib/seller';
import { siteOrigin } from '@/lib/sites/hosts';

export const metadata: Metadata = { title: 'My website' };

export default async function SellerWebsitePage() {
  const site = await getSellerSite();
  if (!site) notFound();
  const liveUrl = site.host ? siteOrigin(site.host, getServerEnv().NEXT_PUBLIC_SITE_URL) : null;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">My website</h1>
        <p className="mt-1 text-teal">
          A professional website built from your company profile and products. No need to enter
          anything twice.
        </p>
      </div>
      <SiteEditor site={site} liveUrl={liveUrl} />
    </div>
  );
}
