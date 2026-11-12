import { EmptyState } from '@digimart/ui';
import { History } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActivityTable } from '@/components/admin/activity-table';
import { AdminHeader, FilterTabs } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { getAdminActivity } from '@/lib/admin';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';

export const metadata: Metadata = { title: 'Activity log' };

const TYPES = [
  ['company', 'Sellers'],
  ['product', 'Products'],
  ['requirement', 'Buy leads'],
  ['review', 'Reviews'],
  ['user', 'Users'],
  ['category', 'Categories'],
  ['banner', 'Banners'],
  ['brand', 'Brands'],
  ['testimonial', 'Testimonials'],
  ['stat', 'Stats'],
  ['page', 'Pages'],
  ['faq', 'FAQs'],
] as const;

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const entityType = enumParam(
    params,
    'entityType',
    TYPES.map(([type]) => type),
  );
  const entityId = textParam(params, 'entityId', 40);
  const page = pageParam(params);
  const { data, meta } = await getAdminActivity({ entityType, entityId, page, limit: 30 });
  const href = (next: { entityType?: string; page?: number }) =>
    hrefWith('/admin/activity', {
      entityType: next.entityType,
      entityId: next.entityType === entityType ? entityId : undefined,
      page: next.page,
    });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Activity log"
        description={
          entityId ? (
            <>
              History of one record ·{' '}
              <Link href={href({ entityType: undefined })} className="underline">
                show everything
              </Link>
            </>
          ) : (
            'Every admin change: who made it, when and why.'
          )
        }
      />
      <FilterTabs
        label="Filter by record type"
        tabs={[
          { label: 'All', href: href({}), active: !entityType },
          ...TYPES.map(([type, label]) => ({
            label,
            href: href({ entityType: type }),
            active: entityType === type,
          })),
        ]}
      />
      {data.length === 0 ? (
        <EmptyState icon={<History />} title="Nothing here yet" description="Try another filter." />
      ) : (
        <ActivityTable entries={data} caption="Admin activity" />
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ entityType, page: p })}
      />
    </div>
  );
}
