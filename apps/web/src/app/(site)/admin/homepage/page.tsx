import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs } from '@/components/admin/list-chrome';
import { getAdminHomepage } from '@/lib/admin';
import { enumParam, type SearchParams } from '@/lib/list-params';
import { BannersManager, BrandsManager, StatsManager, TestimonialsManager } from './managers';

export const metadata: Metadata = { title: 'Homepage' };

const TABS = [
  ['banners', 'Hero banners'],
  ['stats', 'Trust stats'],
  ['brands', 'Premium brands'],
  ['testimonials', 'Testimonials'],
] as const;
type Tab = (typeof TABS)[number][0];

/** Homepage content managed without touching the database (Phase 2 "done when"). */
export default async function AdminHomepagePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const tab: Tab =
    enumParam(
      await searchParams,
      'tab',
      TABS.map(([key]) => key),
    ) ?? 'banners';
  const content = await getAdminHomepage();

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Homepage"
        description={
          <>
            Changes appear on the{' '}
            <Link href="/" className="underline">
              homepage
            </Link>{' '}
            straight away. Featured Products fills itself with Gold and Platinum sellers’ products,
            plus anything featured on the{' '}
            <Link href="/admin/products?status=ACTIVE&featured=true" className="underline">
              Products
            </Link>{' '}
            page. Premium Brands starts with Platinum sellers’ logos. Trending categories are in{' '}
            <Link href="/admin/categories" className="underline">
              Categories
            </Link>
            .
          </>
        }
      />
      <FilterTabs
        label="Homepage sections"
        tabs={TABS.map(([key, label]) => ({
          label,
          href: `/admin/homepage?tab=${key}`,
          active: key === tab,
        }))}
      />
      {tab === 'banners' ? <BannersManager items={content.banners} /> : null}
      {tab === 'stats' ? <StatsManager items={content.stats} /> : null}
      {tab === 'brands' ? <BrandsManager items={content.brands} /> : null}
      {tab === 'testimonials' ? <TestimonialsManager items={content.testimonials} /> : null}
    </div>
  );
}
