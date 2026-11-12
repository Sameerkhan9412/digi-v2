import { formatINR, QUOTATION_STATUSES } from '@digimart/shared';
import { Badge, buttonClasses, cn, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { FileSpreadsheet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { formatDate } from '@/lib/format';
import { getSellerQuotations } from '@/lib/seller';

export const metadata: Metadata = { title: 'Quotations' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const LABELS = { SENT: 'Awaiting buyer', ACCEPTED: 'Accepted', REJECTED: 'Declined' } as const;
const VARIANTS = { SENT: 'warning', ACCEPTED: 'success', REJECTED: 'neutral' } as const;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Quotations the company has sent, with the buyer's decision. */
export default async function SellerQuotationsPage({ searchParams }: Props) {
  const query = await searchParams;
  const status = QUOTATION_STATUSES.find((s) => s === one(query.status));
  const enquiryId = one(query.enquiryId)?.slice(0, 40) || undefined;
  const page = Math.min(100, Math.max(1, Number(one(query.page)) || 1));
  const { data, meta } = await getSellerQuotations({ status, enquiryId, page, limit: 20 });

  const href = (next: { status?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (next.status) params.set('status', next.status);
    if (enquiryId) params.set('enquiryId', enquiryId);
    if (next.page && next.page > 1) params.set('page', String(next.page));
    const qs = params.toString();
    return qs ? `/seller/quotations?${qs}` : '/seller/quotations';
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Quotations</h1>
          <p className="mt-1 text-teal">
            Send quotes from an enquiry or a buy lead; buyers accept or decline them here.
          </p>
        </div>
        <Link href="/seller/leads" className={buttonClasses({ variant: 'accent', size: 'sm' })}>
          Find buy leads
        </Link>
      </div>
      {enquiryId ? (
        <p className="flex flex-wrap items-center gap-3 rounded-control p-3 text-sm shadow-neu-inset">
          Showing quotations for one enquiry.
          <Link
            href="/seller/quotations"
            className="font-semibold text-brand-strong hover:underline"
          >
            Show all
          </Link>
        </p>
      ) : null}
      <nav aria-label="Filter by decision" className="overflow-x-auto">
        <ul className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
          {[undefined, ...QUOTATION_STATUSES].map((value) => (
            <li key={value ?? 'all'}>
              <Link
                href={href({ status: value })}
                aria-current={value === status ? 'page' : undefined}
                className={cn(
                  'inline-flex rounded-full px-4 py-2 text-sm font-medium',
                  value === status
                    ? 'bg-surface text-navy shadow-neu-raised-sm'
                    : 'text-teal hover:text-navy',
                )}
              >
                {value ? LABELS[value] : 'All'}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {data.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet />}
          title="No quotations here"
          description="Open an enquiry or a buy lead and use “Send Quotation”."
        />
      ) : (
        <Table caption="Quotations sent">
          <THead>
            <tr>
              <Th>Items</Th>
              <Th className="text-right">Total</Th>
              <Th>Valid till</Th>
              <Th>Sent</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Conversation</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((quote) => (
              <tr key={quote.id}>
                <Td>
                  <span className="block min-w-48 font-medium">
                    {quote.items[0]?.name}
                    {quote.items.length > 1 ? ` + ${quote.items.length - 1} more` : ''}
                  </span>
                  <span className="text-xs text-muted">
                    {quote.requirementId ? 'Buy lead' : 'Enquiry'}
                    {quote.deliveryDays !== null ? ` · delivery ${quote.deliveryDays} days` : ''}
                  </span>
                </Td>
                <Td className="whitespace-nowrap text-right font-semibold">
                  {formatINR(quote.total, { paise: true })}
                </Td>
                <Td className="whitespace-nowrap">
                  {quote.validTill ?? '–'}
                  {quote.isExpired && quote.status === 'SENT' ? (
                    <Badge variant="danger" className="ml-2">
                      Expired
                    </Badge>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(quote.createdAt)}</Td>
                <Td>
                  <Badge variant={VARIANTS[quote.status]}>{LABELS[quote.status]}</Badge>
                </Td>
                <Td>
                  {quote.enquiryId ? (
                    <Link
                      href={`/seller/enquiries/${quote.enquiryId}`}
                      className="whitespace-nowrap text-sm font-medium text-brand-strong hover:underline"
                    >
                      Open thread
                    </Link>
                  ) : null}
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ status, page: p })}
      />
    </div>
  );
}
