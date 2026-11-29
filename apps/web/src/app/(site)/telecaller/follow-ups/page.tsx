import type { Metadata } from 'next';
import { FollowUpsView } from '@/components/admin/crm/follow-ups-view';
import { FilterTabs } from '@/components/admin/list-chrome';
import type { SearchParams } from '@/lib/list-params';

export const metadata: Metadata = { title: 'Follow-ups' };

const TABS = [
  ['today', 'Today'],
  ['overdue', 'Overdue'],
  ['callbacks', 'Callbacks'],
  ['upcoming', 'Upcoming'],
] as const;

export default function TelecallerFollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <FollowUpsView
      searchParams={searchParams}
      leadBase="/telecaller/leads"
      listBase="/telecaller/follow-ups"
      tabs={({ when }) => (
        <FilterTabs
          label="Follow-ups"
          tabs={TABS.map(([key, label]) => ({
            label,
            href: `/telecaller/follow-ups?when=${key}`,
            active: when === key,
          }))}
        />
      )}
    />
  );
}
