import { buttonClasses } from '@digimart/ui';
import {
  Bell,
  ClipboardList,
  FileSpreadsheet,
  Heart,
  LayoutDashboard,
  MessageSquare,
  Send,
  UserRound,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DashboardNav, type DashboardNavItem } from '@/components/dashboard/dashboard-nav';

export const metadata: Metadata = {
  title: { template: '%s · My Dashboard', default: 'My Dashboard' },
  robots: { index: false, follow: false },
};

const NAV: DashboardNavItem[] = [
  { href: '/buyer', label: 'Overview', icon: <LayoutDashboard />, exact: true },
  { href: '/buyer/requirements', label: 'My requirements', icon: <ClipboardList /> },
  { href: '/buyer/quotes', label: 'Quotes received', icon: <FileSpreadsheet /> },
  { href: '/buyer/enquiries', label: 'My enquiries', icon: <Send /> },
  { href: '/buyer/saved', label: 'Saved', icon: <Heart /> },
  { href: '/messages', label: 'Messages', icon: <MessageSquare /> },
  { href: '/account/notifications', label: 'Notifications', icon: <Bell /> },
  { href: '/account/complete-profile', label: 'Profile', icon: <UserRound /> },
];

/** Buyer dashboard shell (middleware already requires sign-in for /buyer). */
export default function BuyerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:px-6">
      <aside className="lg:sticky lg:top-40 lg:self-start">
        <DashboardNav
          title="My Dashboard"
          items={NAV}
          footer={
            <Link
              href="/post-requirement"
              className={buttonClasses({ variant: 'accent', size: 'sm', fullWidth: true })}
            >
              Post Requirement
            </Link>
          }
        />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
