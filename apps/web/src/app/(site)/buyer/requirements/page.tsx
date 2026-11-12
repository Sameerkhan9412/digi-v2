import { buttonClasses, EmptyState } from '@digimart/ui';
import { ClipboardList } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getMyRequirements } from '@/lib/account';
import { budgetText, formatDate } from '@/lib/format';
import { CloseRequirementButton } from '../actions';

export const metadata: Metadata = { title: 'My requirements' };

type Props = { searchParams: Promise<{ page?: string }> };

export default async function MyRequirementsPage({ searchParams }: Props) {
  const page = Math.min(100, Math.max(1, Number((await searchParams).page) || 1));
  const { data, meta } = await getMyRequirements(page, 20);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">My requirements</h1>
          <p className="mt-1 text-teal">
            Everything you have asked suppliers for, and the quotes each one received.
          </p>
        </div>
        <Link href="/post-requirement" className={buttonClasses({ variant: 'accent', size: 'sm' })}>
          Post Requirement
        </Link>
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="You have not posted a requirement yet"
          description="Tell suppliers what you need and compare their quotations here."
          action={
            <Link href="/post-requirement" className={buttonClasses({ variant: 'accent' })}>
              Post your first requirement
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {data.map((requirement) => {
            const budget = budgetText(requirement.budget);
            const closable = requirement.status === 'OPEN' || requirement.status === 'PENDING';
            return (
              <li
                key={requirement.id}
                className="flex flex-col gap-3 rounded-card bg-surface p-5 shadow-neu-raised-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold leading-snug">{requirement.title}</h2>
                    <p className="mt-1 text-sm text-muted">
                      Posted {formatDate(requirement.createdAt)}
                      {requirement.category ? ` · ${requirement.category.name}` : ''}
                    </p>
                  </div>
                  <StatusBadge kind="requirement" status={requirement.status} />
                </div>
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  {requirement.quantity ? (
                    <div className="flex gap-1.5">
                      <dt className="text-muted">Quantity</dt>
                      <dd className="font-medium">
                        {requirement.quantity} {requirement.unit}
                      </dd>
                    </div>
                  ) : null}
                  {budget ? (
                    <div className="flex gap-1.5">
                      <dt className="text-muted">Budget</dt>
                      <dd className="font-medium">{budget}</dd>
                    </div>
                  ) : null}
                  {requirement.city ? (
                    <div className="flex gap-1.5">
                      <dt className="text-muted">Deliver to</dt>
                      <dd className="font-medium">{requirement.city}</dd>
                    </div>
                  ) : null}
                </dl>
                {requirement.status === 'PENDING' ? (
                  <p className="text-sm text-teal">
                    Our team is checking this requirement before suppliers see it.
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-3 border-t border-shadow-dark pt-3">
                  {requirement.quotationCount > 0 ? (
                    <Link
                      href={`/buyer/quotes?requirementId=${requirement.id}`}
                      className={buttonClasses({ variant: 'primary', size: 'sm' })}
                    >
                      Compare {requirement.quotationCount}{' '}
                      {requirement.quotationCount === 1 ? 'quote' : 'quotes'}
                    </Link>
                  ) : (
                    <span className="text-sm text-muted">No quotes yet</span>
                  )}
                  {requirement.status === 'OPEN' ? (
                    <Link
                      href={`/buy-leads/${requirement.id}`}
                      className="text-sm font-medium text-brand-strong hover:underline"
                    >
                      View as suppliers see it
                    </Link>
                  ) : null}
                  <span className="ml-auto">
                    {closable ? (
                      <CloseRequirementButton id={requirement.id} title={requirement.title} />
                    ) : null}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => (p > 1 ? `/buyer/requirements?page=${p}` : '/buyer/requirements')}
      />
    </div>
  );
}
