import { buttonClasses } from '@digimart/ui';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CreditCard,
  ClipboardList,
  FileSpreadsheet,
  Globe,
  Inbox,
  LayoutDashboard,
  MessageSquare,
  Package,
  Plus,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DashboardNav, type DashboardNavItem } from '@/components/dashboard/dashboard-nav';

export const metadata: Metadata = {
  title: { template: '%s · Seller Dashboard', default: 'Seller Dashboard' },
  robots: { index: false, follow: false },
};

const NAV: DashboardNavItem[] = [
  { href: '/seller', label: 'Overview', icon: <LayoutDashboard />, exact: true },
  { href: '/seller/analytics', label: 'Analytics', icon: <BarChart3 /> },
  { href: '/seller/products', label: 'Products', icon: <Package /> },
  { href: '/seller/enquiries', label: 'Enquiries', icon: <Inbox /> },
  { href: '/seller/leads', label: 'Buy leads', icon: <ClipboardList /> },
  { href: '/seller/quotations', label: 'Quotations', icon: <FileSpreadsheet /> },
  { href: '/messages', label: 'Messages', icon: <MessageSquare /> },
  { href: '/seller/profile', label: 'Company profile', icon: <Building2 /> },
  { href: '/seller/website', label: 'My website', icon: <Globe /> },
  { href: '/seller/flipbook', label: 'Flipbook', icon: <BookOpen /> },
  { href: '/seller/billing', label: 'Plan & billing', icon: <CreditCard /> },
  { href: '/account/notifications', label: 'Notifications', icon: <Bell /> },
];

/** Seller workspace shell. Middleware sends users without a company to onboarding. */
export default function SellerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:px-6">
      <aside className="lg:sticky lg:top-40 lg:self-start">
        <DashboardNav
          title="Seller Dashboard"
          items={NAV}
          footer={
            <Link
              href="/seller/products/new"
              className={buttonClasses({ variant: 'accent', size: 'sm', fullWidth: true })}
            >
              <Plus aria-hidden="true" className="size-4" />
              Add product
            </Link>
          }
        />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
