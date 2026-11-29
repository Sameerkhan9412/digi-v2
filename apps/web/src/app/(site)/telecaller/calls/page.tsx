import type { Metadata } from 'next';
import { CallsView } from '@/components/admin/crm/calls-view';
import type { SearchParams } from '@/lib/list-params';

export const metadata: Metadata = { title: 'My calls' };

export default function TelecallerCallsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <CallsView
      searchParams={searchParams}
      leadBase="/telecaller/leads"
      listBase="/telecaller/calls"
      tabs={() => null}
    />
  );
}
