import { buttonClasses } from '@digimart/ui';
import { CalendarClock, History, LayoutDashboard, ListChecks, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DashboardNav, type DashboardNavItem } from '@/components/dashboard/dashboard-nav';
import { getCurrentUser } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: { template: '%s · Calling panel', default: 'Calling panel' },
  robots: { index: false, follow: false },
};

const NAV: DashboardNavItem[] = [
  { href: '/telecaller', label: 'My day', icon: <LayoutDashboard />, exact: true },
  { href: '/telecaller/leads', label: 'My leads', icon: <ListChecks /> },
  { href: '/telecaller/follow-ups', label: 'Follow-ups', icon: <CalendarClock /> },
  { href: '/telecaller/calls', label: 'My calls', icon: <History /> },
];

/**
 * The telecalling team's own workspace: their assigned leads, calls and follow-ups, apart from
 * the admin panel. Middleware makes sure the visitor is signed in; the CRM API decides what they
 * may see (a telecaller only ever gets their own leads).
 */
export default async function TelecallerLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const allowed = user && (user.crmRole !== null || user.role === 'ADMIN');
  if (!allowed) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
        <h1 className="text-2xl font-semibold">This area is for the calling team</h1>
        <p className="text-teal">
          Your account is not on the Digimart 360 calling team. If you should have access, ask an
          administrator to add you.
        </p>
        <Link href="/" className={buttonClasses({ variant: 'primary' })}>
          Back to Digimart 360
        </Link>
      </div>
    );
  }
  const manager = user.role === 'ADMIN' || user.crmRole !== 'TELECALLER';
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:px-6">
      <aside className="lg:sticky lg:top-40 lg:self-start">
        <DashboardNav
          title="Calling panel"
          items={NAV}
          footer={
            manager ? (
              <Link
                href="/admin/telecrm"
                className="mt-3 flex items-center gap-2 rounded-control px-3 py-2 text-sm font-medium text-teal hover:text-navy"
              >
                <ShieldCheck aria-hidden="true" className="size-4" />
                Manager view
              </Link>
            ) : undefined
          }
        />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
