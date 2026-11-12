import { ENQUIRY_STATUSES } from '@digimart/shared';
import { Button, buttonClasses, cn, EmptyState, Input } from '@digimart/ui';
import { Inbox, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { timeAgo } from '@/lib/format';
import { getSellerEnquiries } from '@/lib/seller';

export const metadata: Metadata = { title: 'Enquiries' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Status = (typeof ENQUIRY_STATUSES)[number];

const LABELS: Record<Status, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUOTED: 'Quoted',
  WON: 'Won',
  LOST: 'Lost',
};
const SOURCES: Record<string, string> = {
  MARKETPLACE: 'Enquiry',
  WEBSITE: 'Website',
  BUY_LEAD: 'Buy lead',
  CONTACT_REVEAL: 'Viewed contact',
};

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Lead inbox with the status pipeline New → Contacted → Quoted → Won / Lost. */
export default async function SellerEnquiriesPage({ searchParams }: Props) {
  const query = await searchParams;
  const status = ENQUIRY_STATUSES.find((s) => s === one(query.status));
  const unread = one(query.unread) === 'true';
  const q = one(query.q)?.trim().slice(0, 120) || undefined;
  const page = Math.min(100, Math.max(1, Number(one(query.page)) || 1));

  // The list plus one tiny count request per pipeline stage, in parallel.
  const [list, ...counts] = await Promise.all([
    getSellerEnquiries({
      status,
      q,
      page,
      limit: 20,
      ...(unread ? { unread: 'true' as const } : {}),
    }),
    getSellerEnquiries({ limit: 1 }),
    ...ENQUIRY_STATUSES.map((s) => getSellerEnquiries({ status: s, limit: 1 })),
  ]);
  const totals = counts.map((c) => c.meta.total);

  const href = (next: { status?: Status; unread?: boolean; page?: number }) => {
    const params = new URLSearchParams();
    if (next.status) params.set('status', next.status);
    if (next.unread) params.set('unread', 'true');
    if (q) params.set('q', q);
    if (next.page && next.page > 1) params.set('page', String(next.page));
    const qs = params.toString();
    return qs ? `/seller/enquiries?${qs}` : '/seller/enquiries';
  };
  const tabs: { value?: Status; label: string; count: number }[] = [
    { label: 'All', count: totals[0] ?? 0 },
    ...ENQUIRY_STATUSES.map((s, i) => ({ value: s, label: LABELS[s], count: totals[i + 1] ?? 0 })),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Enquiries</h1>
        <p className="mt-1 text-teal">Reply quickly: buyers usually contact several suppliers.</p>
      </div>

      <nav aria-label="Pipeline stage" className="overflow-x-auto">
        <ol className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
          {tabs.map((tab) => (
            <li key={tab.label}>
              <Link
                href={href({ status: tab.value, unread })}
                aria-current={tab.value === status ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium',
                  tab.value === status
                    ? 'bg-surface text-navy shadow-neu-raised-sm'
                    : 'text-teal hover:text-navy',
                )}
              >
                {tab.label}
                <span className="rounded-full bg-shadow-dark/40 px-2 text-xs">{tab.count}</span>
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Link
          href={href({ status, unread: !unread })}
          aria-pressed={unread}
          className={buttonClasses({ size: 'sm', variant: unread ? 'primary' : 'neutral' })}
        >
          {unread ? 'Showing unread only' : 'Show unread only'}
        </Link>
        <form method="get" role="search" className="flex items-end gap-2">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          {unread ? <input type="hidden" name="unread" value="true" /> : null}
          <Input
            label="Search enquiries"
            hideLabel
            name="q"
            defaultValue={q}
            placeholder="Buyer, product or message"
            leftIcon={<Search aria-hidden="true" className="size-4" />}
          />
          <Button type="submit">Search</Button>
        </form>
      </div>

      {list.data.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title={status || unread || q ? 'Nothing here' : 'No enquiries yet'}
          description={
            status || unread || q
              ? 'Try another stage or clear the search.'
              : 'Enquiries from product pages and your buy-lead quotes land here.'
          }
          action={
            <Link href="/seller/leads" className={buttonClasses({ variant: 'primary' })}>
              Browse buy leads
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-card bg-surface shadow-neu-raised-sm">
          {list.data.map((enquiry) => (
            <li key={enquiry.id} className="border-b border-shadow-dark last:border-b-0">
              <Link
                href={`/seller/enquiries/${enquiry.id}`}
                className="flex gap-3 px-4 py-4 hover:bg-shadow-dark/15"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-2 size-2 shrink-0 rounded-full',
                    !enquiry.isRead || enquiry.unreadCount > 0
                      ? 'bg-accent-strong'
                      : 'bg-transparent',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className={enquiry.isRead ? 'font-medium' : 'font-semibold'}>
                      {!enquiry.isRead ? <span className="sr-only">New: </span> : null}
                      {enquiry.buyerName}
                      {enquiry.buyerCity ? (
                        <span className="font-normal text-muted"> · {enquiry.buyerCity}</span>
                      ) : null}
                    </span>
                    <time dateTime={enquiry.lastMessageAt} className="text-xs text-muted">
                      {timeAgo(enquiry.lastMessageAt)}
                    </time>
                  </span>
                  <span className="block truncate text-sm text-teal">
                    {SOURCES[enquiry.source] ?? 'Enquiry'}: {enquiry.subject}
                    {enquiry.quantity ? ` · ${enquiry.quantity} ${enquiry.unit ?? ''}` : ''}
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-3">
                    <span className="truncate text-sm text-muted">{enquiry.lastMessage}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      {enquiry.unreadCount > 0 ? (
                        <span className="text-xs font-semibold text-accent-strong">
                          {enquiry.unreadCount} new
                        </span>
                      ) : null}
                      <StatusBadge kind="pipeline" status={enquiry.status} />
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <PageLinks
        page={list.meta.page}
        pageCount={list.meta.pageCount}
        hrefFor={(p) => href({ status, unread, page: p })}
      />
    </div>
  );
}
