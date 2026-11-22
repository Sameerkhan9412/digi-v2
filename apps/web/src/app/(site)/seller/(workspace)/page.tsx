import { buttonClasses, EmptyState, StatTile } from '@digimart/ui';
import { ClipboardList, Coins, Eye, FileSpreadsheet, Inbox, Package, Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { CompletenessMeter } from '@/components/seller/completeness-meter';
import { getBillingSummary } from '@/lib/billing';
import { formatDate, timeAgo } from '@/lib/format';
import { getSellerOverview } from '@/lib/seller';

export const metadata: Metadata = { title: 'Overview' };

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

/** Seller dashboard home: counts, profile completeness and the latest enquiries. */
export default async function SellerOverviewPage() {
  const [overview, billing] = await Promise.all([
    getSellerOverview(),
    getBillingSummary('/seller'),
  ]);
  if (!overview) notFound();
  const { company, stats } = overview;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{company.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-teal">
            <StatusBadge kind="company" status={company.status} />
            {company.status === 'APPROVED' ? (
              <Link
                href={`/company/${company.slug}`}
                className="text-sm font-medium text-brand-strong hover:underline"
              >
                View public profile
              </Link>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/seller/analytics"
            className={buttonClasses({ variant: 'neutral', size: 'sm' })}
          >
            View analytics
          </Link>
          <Link
            href="/seller/products/new"
            className={buttonClasses({ variant: 'accent', size: 'sm' })}
          >
            Add product
          </Link>
        </div>
      </div>

      {company.status === 'PENDING' ? (
        <p className="rounded-card p-4 text-sm text-teal shadow-neu-inset">
          Your company is under review. You can add products, reply to enquiries and quote on buy
          leads now; your profile and live products appear in the marketplace once approved.
        </p>
      ) : null}
      {company.status === 'REJECTED' || company.status === 'SUSPENDED' ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-card border border-danger-strong/40 p-4 text-sm shadow-neu-inset"
        >
          <p className="font-semibold text-danger-strong">
            {company.status === 'REJECTED'
              ? 'Your seller application needs changes'
              : 'Your company is suspended and hidden from buyers'}
          </p>
          {company.statusReason ? <p>Reason: {company.statusReason}</p> : null}
          <p className="text-teal">
            {company.status === 'REJECTED' ? (
              <>
                <Link href="/seller/profile" className="font-semibold underline">
                  Update your company profile
                </Link>{' '}
                and it goes back for review automatically.
              </>
            ) : (
              <>
                Contact{' '}
                <Link href="/contact" className="font-semibold underline">
                  support
                </Link>{' '}
                to resolve this.
              </>
            )}
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {billing ? (
          <Link href="/seller/billing?tab=credits" className="rounded-card">
            <StatTile
              label={`Lead credits · ${billing.plan.name} plan`}
              value={new Intl.NumberFormat('en-IN').format(billing.credits.balance)}
              hint={
                billing.credits.next
                  ? `+${billing.credits.next.amount} on ${formatDate(billing.credits.next.at)}`
                  : billing.credits.balance === 0
                    ? 'Buy credits to unlock buy leads'
                    : undefined
              }
              icon={<Coins />}
            />
          </Link>
        ) : null}
        <Link href="/seller/enquiries" className="rounded-card">
          <StatTile
            label="Enquiries this month"
            value={n(stats.enquiriesThisMonth)}
            hint={stats.unreadEnquiries ? `${n(stats.unreadEnquiries)} unread` : undefined}
            icon={<Inbox />}
          />
        </Link>
        <Link href="/seller/leads" className="rounded-card">
          <StatTile
            label="Open buy leads in your categories"
            value={n(stats.openLeads)}
            icon={<ClipboardList />}
          />
        </Link>
        <Link href="/seller/quotations" className="rounded-card">
          <StatTile
            label="Quotes sent this month"
            value={n(stats.quotesSentThisMonth)}
            hint={stats.quotesAccepted ? `${n(stats.quotesAccepted)} accepted overall` : undefined}
            icon={<FileSpreadsheet />}
          />
        </Link>
        <StatTile label="Product views" value={n(stats.productViews)} icon={<Eye />} />
        <Link href="/seller/products" className="rounded-card">
          <StatTile
            label="Live products"
            value={n(stats.products.active)}
            hint={[
              stats.products.draft ? `${stats.products.draft} drafts` : null,
              stats.products.pending ? `${stats.products.pending} in review` : null,
              stats.products.rejected ? `${stats.products.rejected} rejected` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            icon={<Package />}
          />
        </Link>
        <StatTile
          label="Rating"
          value={overview.rating.count ? overview.rating.average.toFixed(1) : '–'}
          hint={overview.rating.count ? `${n(overview.rating.count)} reviews` : 'No reviews yet'}
          icon={<Star />}
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="latest-enquiries">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 id="latest-enquiries" className="text-lg font-semibold">
              Latest enquiries
            </h2>
            <Link
              href="/seller/enquiries"
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              Open inbox →
            </Link>
          </div>
          {overview.latestEnquiries.length === 0 ? (
            <EmptyState
              icon={<Inbox />}
              title="No enquiries yet"
              description="Add products with clear photos and prices; buyers enquire from product pages."
              action={
                <Link href="/seller/leads" className={buttonClasses({ variant: 'primary' })}>
                  Find buy leads now
                </Link>
              }
            />
          ) : (
            <ul className="flex flex-col divide-y divide-shadow-dark rounded-card bg-surface px-4 shadow-neu-raised-sm">
              {overview.latestEnquiries.map((enquiry) => (
                <li key={enquiry.id}>
                  <Link
                    href={`/seller/enquiries/${enquiry.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span className="min-w-0">
                      <span className={enquiry.isRead ? 'font-medium' : 'font-semibold'}>
                        {enquiry.buyerName}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {enquiry.subject} · {timeAgo(enquiry.createdAt)}
                      </span>
                    </span>
                    <StatusBadge kind="pipeline" status={enquiry.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="self-start rounded-card bg-surface p-5 shadow-neu-raised-sm">
          <CompletenessMeter
            completeness={overview.completeness}
            fixHref="/seller/profile"
            compact
          />
        </aside>
      </div>
    </div>
  );
}
