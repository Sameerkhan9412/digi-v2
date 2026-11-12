import { formatINR } from '@digimart/shared';
import { Badge, buttonClasses, EmptyState, Rating } from '@digimart/ui';
import { Columns3, Trophy } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getQuotation, type Quotation } from '@/lib/account';
import { formatDate } from '@/lib/format';
import { QuoteDecision } from '../../actions';
import { MAX_COMPARE } from '../constants';

export const metadata: Metadata = { title: 'Compare quotes' };

type Props = { searchParams: Promise<{ ids?: string }> };

function Best({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-strong">
      <Trophy aria-hidden="true" className="size-3.5" />
      {children}
    </span>
  );
}

/** Side-by-side comparison of up to three quotations (flat table: dense data stays readable). */
export default async function CompareQuotesPage({ searchParams }: Props) {
  const ids = [...new Set(((await searchParams).ids ?? '').split(','))]
    .map((id) => id.trim())
    .filter((id) => /^[\w-]{1,40}$/.test(id))
    .slice(0, MAX_COMPARE);
  const quotes = (await Promise.all(ids.map((id) => getQuotation(id)))).filter(
    (quote): quote is Quotation => quote !== null,
  );

  if (quotes.length < 2) {
    return (
      <EmptyState
        icon={<Columns3 />}
        title="Pick two or three quotes to compare"
        description="Tick “Compare” on the quotes you want to see side by side."
        action={
          <Link href="/buyer/quotes" className={buttonClasses({ variant: 'primary' })}>
            Back to quotes
          </Link>
        }
      />
    );
  }

  const live = quotes.filter((q) => !q.isExpired && q.status !== 'REJECTED');
  const lowest = Math.min(...live.map((q) => q.total));
  const fastest = Math.min(
    ...live.flatMap((q) => (q.deliveryDays === null ? [] : [q.deliveryDays])),
  );
  const bestRated = Math.max(...live.map((q) => q.company.rating.average));

  const rows: { label: string; cell: (q: Quotation) => ReactNode }[] = [
    {
      label: 'Total (incl. GST)',
      cell: (q) => (
        <div className="flex flex-col gap-1">
          <span className="font-heading text-lg font-semibold">
            {formatINR(q.total, { paise: true })}
          </span>
          {live.length > 1 && live.includes(q) && q.total === lowest ? (
            <Best>Lowest price</Best>
          ) : null}
        </div>
      ),
    },
    { label: 'Subtotal', cell: (q) => formatINR(q.subtotal, { paise: true }) },
    {
      label: 'GST',
      cell: (q) => `${q.gstPercent}% · ${formatINR(q.gstAmount, { paise: true })}`,
    },
    {
      label: 'Delivery',
      cell: (q) =>
        q.deliveryDays === null ? (
          <span className="text-muted">Not stated</span>
        ) : (
          <div className="flex flex-col gap-1">
            <span>{q.deliveryDays} days</span>
            {live.length > 1 && live.includes(q) && q.deliveryDays === fastest ? (
              <Best>Fastest</Best>
            ) : null}
          </div>
        ),
    },
    {
      label: 'Valid till',
      cell: (q) =>
        q.validTill ? (
          q.isExpired ? (
            <Badge variant="danger">Expired {q.validTill}</Badge>
          ) : (
            formatDate(`${q.validTill}T00:00:00+05:30`)
          )
        ) : (
          <span className="text-muted">Not stated</span>
        ),
    },
    {
      label: 'Seller rating',
      cell: (q) =>
        q.company.rating.count > 0 ? (
          <div className="flex flex-col gap-1">
            <Rating value={q.company.rating.average} count={q.company.rating.count} size="sm" />
            {live.length > 1 && live.includes(q) && q.company.rating.average === bestRated ? (
              <Best>Best rated</Best>
            ) : null}
          </div>
        ) : (
          <span className="text-muted">No reviews yet</span>
        ),
    },
    {
      label: 'Items',
      cell: (q) => (
        <ul className="flex flex-col gap-1 text-sm">
          {q.items.map((item, index) => (
            <li key={`${item.name}-${index}`}>
              {item.name}: {item.quantity} {item.unit} ×{' '}
              {formatINR(item.unitPrice, { paise: true })}
            </li>
          ))}
        </ul>
      ),
    },
    {
      label: 'Terms',
      cell: (q) =>
        q.terms ? (
          <p className="whitespace-pre-line text-sm">{q.terms}</p>
        ) : (
          <span className="text-muted">None</span>
        ),
    },
    { label: 'Status', cell: (q) => <StatusBadge kind="quotation" status={q.status} /> },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Compare quotes</h1>
          <p className="mt-1 text-teal">
            Highlights consider only quotes that are still valid and not declined.
          </p>
        </div>
        <Link href="/buyer/quotes" className={buttonClasses({ size: 'sm' })}>
          Back to quotes
        </Link>
      </div>

      <div className="overflow-x-auto rounded-card bg-surface shadow-neu-raised-sm">
        <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
          <caption className="sr-only">Quotations compared side by side</caption>
          <thead>
            <tr className="border-b border-shadow-dark">
              <th scope="col" className="w-36 p-4 text-xs font-semibold uppercase text-muted">
                Supplier
              </th>
              {quotes.map((q) => (
                <th key={q.id} scope="col" className="p-4 align-top">
                  <Link
                    href={`/company/${q.company.slug}`}
                    className="font-semibold text-navy hover:text-brand-strong"
                  >
                    {q.company.name}
                  </Link>
                  <span className="mt-1 flex items-center gap-2 font-normal text-muted">
                    {q.company.city}
                    {q.company.isVerified ? <Badge variant="verified" /> : null}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-shadow-dark">
                <th scope="row" className="bg-shadow-dark/20 p-4 align-top font-medium text-teal">
                  {row.label}
                </th>
                {quotes.map((q) => (
                  <td key={q.id} className="p-4 align-top">
                    {row.cell(q)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className="p-4 align-top font-medium text-teal">
                <span className="sr-only">Actions</span>
              </th>
              {quotes.map((q) => (
                <td key={q.id} className="p-4 align-top">
                  <div className="flex flex-col gap-2">
                    {q.status === 'SENT' && !q.isExpired ? (
                      <QuoteDecision id={q.id} supplier={q.company.name} total={q.total} compact />
                    ) : null}
                    <Link
                      href={`/buyer/quotes/${q.id}`}
                      className="text-sm font-medium text-brand-strong hover:underline"
                    >
                      Full quotation
                    </Link>
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
