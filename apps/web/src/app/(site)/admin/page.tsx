import { Card, EmptyState, StatTile } from '@digimart/ui';
import {
  Building2,
  ClipboardList,
  FileSpreadsheet,
  History,
  Inbox,
  IndianRupee,
  Package,
  Star,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActivityTable } from '@/components/admin/activity-table';
import { AdminHeader } from '@/components/admin/list-chrome';
import { getAdminDashboard } from '@/lib/admin';
import { rupees } from '@/lib/billing-format';

export const metadata: Metadata = { title: 'Dashboard' };

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

export default async function AdminDashboardPage() {
  const d = await getAdminDashboard();

  const queues = [
    {
      label: 'Sellers awaiting approval',
      count: d.sellers.pending,
      href: '/admin/sellers?status=PENDING&sort=oldest',
    },
    {
      label: 'Products awaiting review',
      count: d.products.pending,
      href: '/admin/products?status=PENDING',
    },
    {
      label: 'Buy leads awaiting approval',
      count: d.requirements.pending,
      href: '/admin/buy-leads?status=PENDING',
    },
  ];
  const waiting = queues.reduce((sum, queue) => sum + queue.count, 0);

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Dashboard"
        description={
          waiting > 0 ? `${n(waiting)} item(s) waiting for review.` : 'All queues are clear.'
        }
      />

      <section aria-labelledby="queues" className="grid gap-4 sm:grid-cols-3">
        <h2 id="queues" className="sr-only">
          Moderation queues
        </h2>
        {queues.map((queue) => (
          <Link
            key={queue.label}
            href={queue.href}
            className="flex flex-col gap-1 rounded-card bg-surface p-5 shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
          >
            <span className="font-heading text-3xl font-semibold text-navy">{n(queue.count)}</span>
            <span className="text-sm text-teal">{queue.label}</span>
            <span className="mt-2 text-sm font-semibold text-brand-strong">
              {queue.count > 0 ? 'Review now →' : 'Open list →'}
            </span>
          </Link>
        ))}
      </section>

      <section aria-labelledby="platform">
        <h2 id="platform" className="mb-3 text-lg font-semibold">
          Platform
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            icon={<Users />}
            label="Users"
            value={n(d.users.total)}
            hint={`${n(d.users.newThisWeek)} new this week · ${n(d.users.blocked)} blocked`}
          />
          <StatTile
            icon={<Building2 />}
            label="Sellers"
            value={n(d.sellers.total)}
            hint={`${n(d.sellers.approved)} approved · ${n(d.sellers.verified)} verified`}
          />
          <StatTile
            icon={<Package />}
            label="Products"
            value={n(d.products.total)}
            hint={`${n(d.products.active)} live · ${n(d.products.rejected)} rejected`}
          />
          <StatTile
            icon={<Inbox />}
            label="Enquiries"
            value={n(d.enquiries.total)}
            hint={`${n(d.enquiries.last30Days)} in the last 30 days`}
          />
          <StatTile
            icon={<ClipboardList />}
            label="Buy leads"
            value={n(d.requirements.total)}
            hint={`${n(d.requirements.open)} open`}
          />
          <StatTile
            icon={<FileSpreadsheet />}
            label="Quotations"
            value={n(d.quotations.total)}
            hint={`${n(d.quotations.last30Days)} in the last 30 days`}
          />
          <StatTile
            icon={<IndianRupee />}
            label="Revenue, last 30 days"
            value={rupees(d.revenue.last30DaysPaise)}
            hint={`${n(d.revenue.paidLast30Days)} payments · ${n(d.revenue.activeSubscriptions)} paid plans`}
          />
          <StatTile
            icon={<Star />}
            label="Reviews"
            value={n(d.reviews.total)}
            hint={`${n(d.reviews.hidden)} hidden`}
          />
        </div>
      </section>

      <Card elevation="raised-sm" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Recent admin activity</h2>
          <Link
            href="/admin/activity"
            className="text-sm font-semibold text-brand-strong hover:underline"
          >
            Full log →
          </Link>
        </div>
        {d.recentActivity.length > 0 ? (
          <ActivityTable entries={d.recentActivity} caption="Latest admin changes" />
        ) : (
          <EmptyState
            icon={<History />}
            title="No admin changes yet"
            description="Approvals, edits and blocks will appear here."
          />
        )}
      </Card>
    </div>
  );
}
