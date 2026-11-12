import { buttonClasses, EmptyState } from '@digimart/ui';
import { MessageSquare, Send } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getMyEnquiries } from '@/lib/account';
import { timeAgo } from '@/lib/format';

export const metadata: Metadata = { title: 'My enquiries' };

type Props = { searchParams: Promise<{ page?: string }> };

export default async function MyEnquiriesPage({ searchParams }: Props) {
  const page = Math.min(100, Math.max(1, Number((await searchParams).page) || 1));
  const { data, meta } = await getMyEnquiries(page, 20);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">My enquiries</h1>
        <p className="mt-1 text-teal">
          Enquiries you sent to suppliers, and where each one stands.
        </p>
      </div>
      {data.length === 0 ? (
        <EmptyState
          icon={<Send />}
          title="No enquiries yet"
          description="Use “Get Best Price” on any product to ask the supplier for a quote."
          action={
            <Link href="/categories" className={buttonClasses({ variant: 'primary' })}>
              Browse categories
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {data.map((enquiry) => (
            <li key={enquiry.id}>
              <Link
                href={`/messages/${enquiry.id}`}
                className="flex flex-col gap-2 rounded-card bg-surface p-5 shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
              >
                <span className="flex flex-wrap items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{enquiry.subject}</span>
                    <span className="text-sm text-muted">
                      {enquiry.company.name}
                      {enquiry.quantity ? ` · ${enquiry.quantity} ${enquiry.unit ?? ''}` : ''}
                    </span>
                  </span>
                  <StatusBadge kind="enquiry" status={enquiry.status} />
                </span>
                {enquiry.lastMessage ? (
                  <span className="line-clamp-2 text-sm text-teal">{enquiry.lastMessage}</span>
                ) : null}
                <span className="flex items-center justify-between gap-3 text-xs text-muted">
                  <time dateTime={enquiry.lastMessageAt}>{timeAgo(enquiry.lastMessageAt)}</time>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-brand-strong">
                    <MessageSquare aria-hidden="true" className="size-3.5" />
                    {enquiry.unreadCount > 0
                      ? `${enquiry.unreadCount} new ${enquiry.unreadCount === 1 ? 'reply' : 'replies'}`
                      : 'Open conversation'}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => (p > 1 ? `/buyer/enquiries?page=${p}` : '/buyer/enquiries')}
      />
    </div>
  );
}
