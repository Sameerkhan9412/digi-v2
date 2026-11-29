import type { Metadata } from 'next';
import { LeadView } from '@/components/admin/crm/lead-view';

export const metadata: Metadata = { title: 'Customer' };

export default async function TelecallerLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LeadView id={id} back={{ href: '/telecaller/leads', label: 'My leads' }} />;
}
