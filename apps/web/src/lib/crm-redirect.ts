import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';

/**
 * Telecallers work in their own panel (/telecaller). Links to the admin-area CRM pages (an old
 * bookmark, a notification) send them to the matching page there. Admins, sales managers and
 * viewers are left where they are.
 */
export async function sendTelecallerToPanel(to: string): Promise<void> {
  const user = await getCurrentUser();
  if (user && user.role !== 'ADMIN' && user.crmRole === 'TELECALLER') redirect(to);
}
