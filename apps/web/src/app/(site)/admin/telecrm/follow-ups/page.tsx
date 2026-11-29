import type { Metadata } from 'next';
import { CrmTabs } from '@/components/admin/crm/crm-tabs';
import { FollowUpsView } from '@/components/admin/crm/follow-ups-view';
import { sendTelecallerToPanel } from '@/lib/crm-redirect';
import { firstParam, type SearchParams } from '@/lib/list-params';

export const metadata: Metadata = { title: 'Follow-ups' };

export default async function CrmFollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const when = firstParam((await searchParams).when);
  await sendTelecallerToPanel(
    `/telecaller/follow-ups${when ? `?when=${encodeURIComponent(when)}` : ''}`,
  );
  return (
    <FollowUpsView
      searchParams={searchParams}
      leadBase="/admin/telecrm/leads"
      listBase="/admin/telecrm/follow-ups"
      tabs={({ me, when: current }) => (
        <CrmTabs active={`fu-${current}`} showTeam={me.scope === 'ALL'} />
      )}
    />
  );
}
