import type { Metadata } from 'next';
import { sendTelecallerToPanel } from '@/lib/crm-redirect';
import { LeadView } from '@/components/admin/crm/lead-view';

export const metadata: Metadata = { title: 'Customer' };

export default async function CrmLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await sendTelecallerToPanel(`/telecaller/leads/${id}`);
  return <LeadView id={id} back={{ href: '/admin/telecrm/leads', label: 'All leads' }} />;
}
