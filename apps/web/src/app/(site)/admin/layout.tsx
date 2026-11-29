import {
  Building2,
  ClipboardList,
  CreditCard,
  Crown,
  FileText,
  FolderTree,
  HelpCircle,
  History,
  LayoutDashboard,
  LayoutTemplate,
  Package,
  PhoneCall,
  Star,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DashboardNav, type DashboardNavItem } from '@/components/dashboard/dashboard-nav';
import { getCurrentUser } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: { template: '%s · Admin', default: 'Admin' },
  robots: { index: false, follow: false },
};

const NAV: DashboardNavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: <LayoutDashboard />, exact: true },
  { href: '/admin/sellers', label: 'Sellers', icon: <Building2 /> },
  { href: '/admin/products', label: 'Products', icon: <Package /> },
  { href: '/admin/buy-leads', label: 'Buy leads', icon: <ClipboardList /> },
  { href: '/admin/reviews', label: 'Reviews', icon: <Star /> },
  { href: '/admin/categories', label: 'Categories', icon: <FolderTree /> },
  { href: '/admin/homepage', label: 'Homepage', icon: <LayoutTemplate /> },
  { href: '/admin/pages', label: 'Pages', icon: <FileText /> },
  { href: '/admin/faqs', label: 'Help FAQs', icon: <HelpCircle /> },
  { href: '/admin/payments', label: 'Payments', icon: <CreditCard /> },
  { href: '/admin/plans', label: 'Plans & packs', icon: <Crown /> },
  { href: '/admin/telecrm', label: 'Smart TeleCRM', icon: <PhoneCall /> },
  { href: '/admin/users', label: 'Users', icon: <Users /> },
  { href: '/admin/activity', label: 'Activity log', icon: <History /> },
];

/**
 * Admin panel shell. Middleware sends non-admins away; the API re-checks the ADMIN role
 * against the database on every call (ADR-0012).
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  // CRM team members who are not admins only ever reach /admin/telecrm (middleware); give them
  // the CRM without the admin menu.
  if (user && user.role !== 'ADMIN') {
    return <div className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-6">{children}</div>;
  }
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:px-6">
      <aside className="lg:sticky lg:top-40 lg:self-start">
        <DashboardNav title="Admin Panel" items={NAV} />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
