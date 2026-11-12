import { formatINR } from '@digimart/shared';
import { buttonClasses, EmptyState, StatTile } from '@digimart/ui';
import { ClipboardList, FileSpreadsheet, Heart, Send } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getMyEnquiries, getMyQuotations, getMyRequirements, getSaved } from '@/lib/account';
import { getCurrentUser } from '@/lib/auth/session';
import { timeAgo } from '@/lib/format';

export const metadata: Metadata = { title: 'Overview' };

const count = (value: number) => new Intl.NumberFormat('en-IN').format(value);

/** Buyer dashboard home: totals, quotes waiting for a decision, recent requirements. */
export default async function BuyerOverviewPage() {
  const [user, requirements, waiting, enquiries, savedProducts, savedCompanies] = await Promise.all(
    [
      getCurrentUser(),
      getMyRequirements(1, 5),
      getMyQuotations({ status: 'SENT', limit: 5 }, '/buyer'),
      getMyEnquiries(1, 1),
      getSaved('products', 1, 1),
      getSaved('companies', 1, 1),
    ],
  );
  const firstName = user?.name?.split(' ')[0];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {firstName ? `Namaste, ${firstName}` : 'My Dashboard'}
          </h1>
          <p className="mt-1 text-teal">Track your requirements, quotes and conversations.</p>
        </div>
        {user && !user.profileComplete ? (
          <Link href="/account/complete-profile" className={buttonClasses({ size: 'sm' })}>
            Add your name and mobile
          </Link>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/buyer/requirements" className="rounded-card">
          <StatTile
            label="Requirements posted"
            value={count(requirements.meta.total)}
            icon={<ClipboardList />}
          />
        </Link>
        <Link href="/buyer/quotes?status=SENT" className="rounded-card">
          <StatTile
            label="Quotes awaiting you"
            value={count(waiting.meta.total)}
            icon={<FileSpreadsheet />}
          />
        </Link>
        <Link href="/buyer/enquiries" className="rounded-card">
          <StatTile label="Enquiries sent" value={count(enquiries.meta.total)} icon={<Send />} />
        </Link>
        <Link href="/buyer/saved" className="rounded-card">
          <StatTile
            label="Saved items"
            value={count(savedProducts.meta.total + savedCompanies.meta.total)}
            icon={<Heart />}
          />
        </Link>
      </div>

      <section aria-labelledby="waiting-quotes">
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 id="waiting-quotes" className="text-lg font-semibold">
            Quotes waiting for your decision
          </h2>
          <Link
            href="/buyer/quotes"
            className="text-sm font-semibold text-brand-strong hover:underline"
          >
            All quotes →
          </Link>
        </div>
        {waiting.data.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {waiting.data.map((quote) => (
              <li key={quote.id}>
                <Link
                  href={`/buyer/quotes/${quote.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4 shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">{quote.company.name}</span>
                    <span className="text-sm text-muted">
                      {quote.items[0]?.name}
                      {quote.items.length > 1 ? ` + ${quote.items.length - 1} more` : ''} ·{' '}
                      {timeAgo(quote.createdAt)}
                    </span>
                  </span>
                  <span className="font-heading text-lg font-semibold">
                    {formatINR(quote.total)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<FileSpreadsheet />}
            title="No quotes waiting"
            description="Post a requirement and suppliers will send you quotations to compare."
            action={
              <Link href="/post-requirement" className={buttonClasses({ variant: 'accent' })}>
                Post Requirement
              </Link>
            }
          />
        )}
      </section>

      {requirements.data.length > 0 ? (
        <section aria-labelledby="recent-requirements">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 id="recent-requirements" className="text-lg font-semibold">
              Recent requirements
            </h2>
            <Link
              href="/buyer/requirements"
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              All requirements →
            </Link>
          </div>
          <ul className="flex flex-col divide-y divide-shadow-dark rounded-card bg-surface px-4 shadow-neu-raised-sm">
            {requirements.data.map((requirement) => (
              <li
                key={requirement.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{requirement.title}</span>
                  <span className="text-sm text-muted">{timeAgo(requirement.createdAt)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <StatusBadge kind="requirement" status={requirement.status} />
                  <Link
                    href={`/buyer/quotes?requirementId=${requirement.id}`}
                    className="text-sm font-semibold text-brand-strong hover:underline"
                  >
                    {requirement.quotationCount}{' '}
                    {requirement.quotationCount === 1 ? 'quote' : 'quotes'}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
