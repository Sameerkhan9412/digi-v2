import type { Metadata } from 'next';
import { CallsView } from '@/components/admin/crm/calls-view';
import { CrmTabs } from '@/components/admin/crm/crm-tabs';
import { sendTelecallerToPanel } from '@/lib/crm-redirect';
import type { SearchParams } from '@/lib/list-params';

export const metadata: Metadata = { title: 'Calling history' };

export default async function CrmCallsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await sendTelecallerToPanel('/telecaller/calls');
  return (
    <CallsView
      searchParams={searchParams}
      leadBase="/admin/telecrm/leads"
      listBase="/admin/telecrm/calls"
      tabs={({ me }) => <CrmTabs active="calls" showTeam={me.scope === 'ALL'} />}
    />
  );
}
