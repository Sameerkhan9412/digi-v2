import { buttonClasses, cn, EmptyState } from '@digimart/ui';
import { FileSpreadsheet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { getMyQuotations } from '@/lib/account';
import { QuotePicker } from './quote-picker';

export const metadata: Metadata = { title: 'Quotes received' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const STATUS_TABS = [
  { value: undefined, label: 'All' },
  { value: 'SENT', label: 'Awaiting decision' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'REJECTED', label: 'Declined' },
] as const;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function QuotesPage({ searchParams }: Props) {
  const query = await searchParams;
  const statusParam = one(query.status);
  const status = STATUS_TABS.find((tab) => tab.value === statusParam)?.value;
  const requirementId = one(query.requirementId)?.slice(0, 40) || undefined;
  const page = Math.min(100, Math.max(1, Number(one(query.page)) || 1));
  const { data, meta } = await getMyQuotations({ status, requirementId, page, limit: 20 });

  const href = (next: { status?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (next.status) params.set('status', next.status);
    if (requirementId) params.set('requirementId', requirementId);
    if (next.page && next.page > 1) params.set('page', String(next.page));
    const qs = params.toString();
    return qs ? `/buyer/quotes?${qs}` : '/buyer/quotes';
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Quotes received</h1>
        <p className="mt-1 text-teal">
          Compare prices, delivery and validity, then accept the best offer.
        </p>
      </div>

      {requirementId ? (
        <p className="flex flex-wrap items-center gap-3 rounded-control p-3 text-sm shadow-neu-inset">
          Showing quotes for one requirement.
          <Link href="/buyer/quotes" className="font-semibold text-brand-strong hover:underline">
            Show all quotes
          </Link>
        </p>
      ) : null}

      <nav aria-label="Filter quotes by status" className="overflow-x-auto">
        <ul className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
          {STATUS_TABS.map((tab) => {
            const active = tab.value === status;
            return (
              <li key={tab.label}>
                <Link
                  href={href({ status: tab.value })}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex rounded-full px-4 py-2 text-sm font-medium transition-shadow',
                    active
                      ? 'bg-surface text-navy shadow-neu-raised-sm'
                      : 'text-teal hover:text-navy',
                  )}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {data.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet />}
          title={status ? 'No quotes in this view' : 'No quotes yet'}
          description="Suppliers send quotations when they respond to your requirements and enquiries."
          action={
            <Link href="/post-requirement" className={buttonClasses({ variant: 'accent' })}>
              Post Requirement
            </Link>
          }
        />
      ) : (
        <QuotePicker quotes={data} />
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ status, page: p })}
      />
    </div>
  );
}
