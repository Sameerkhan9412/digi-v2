import { Badge, Button, buttonClasses, cn, EmptyState, Input } from '@digimart/ui';
import { CalendarClock, ClipboardList, MapPin, Search, Send } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { budgetText, locationText, timeAgo } from '@/lib/format';
import { getSellerLeads } from '@/lib/seller';

export const metadata: Metadata = { title: 'Buy leads' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Open requirements matched to the categories the seller lists products in. */
export default async function SellerLeadsPage({ searchParams }: Props) {
  const query = await searchParams;
  const scope = one(query.scope) === 'all' ? 'all' : 'matched';
  const q = one(query.q)?.trim().slice(0, 120) || undefined;
  const page = Math.min(100, Math.max(1, Number(one(query.page)) || 1));
  const { data, meta } = await getSellerLeads({ scope, q, page, limit: 20 });

  const href = (next: { scope?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (next.scope === 'all') params.set('scope', 'all');
    if (q) params.set('q', q);
    if (next.page && next.page > 1) params.set('page', String(next.page));
    const qs = params.toString();
    return qs ? `/seller/leads?${qs}` : '/seller/leads';
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Buy leads</h1>
        <p className="mt-1 text-teal">
          Fresh requirements from buyers. Quote early: the first good quote often wins.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Lead scope">
          <ul className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
            {[
              { value: 'matched', label: 'Matched to my categories' },
              { value: 'all', label: 'All open leads' },
            ].map((tab) => (
              <li key={tab.value}>
                <Link
                  href={href({ scope: tab.value })}
                  aria-current={tab.value === scope ? 'page' : undefined}
                  className={cn(
                    'inline-flex rounded-full px-4 py-2 text-sm font-medium',
                    tab.value === scope
                      ? 'bg-surface text-navy shadow-neu-raised-sm'
                      : 'text-teal hover:text-navy',
                  )}
                >
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <form method="get" role="search" className="flex items-end gap-2">
          {scope === 'all' ? <input type="hidden" name="scope" value="all" /> : null}
          <Input
            label="Search leads"
            hideLabel
            name="q"
            defaultValue={q}
            placeholder="e.g. cotton yarn"
            leftIcon={<Search aria-hidden="true" className="size-4" />}
          />
          <Button type="submit">Search</Button>
        </form>
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={scope === 'matched' ? 'No open leads in your categories' : 'No open leads found'}
          description={
            scope === 'matched'
              ? 'Leads are matched to the categories of your live products. Add products in more categories, or browse all open leads.'
              : 'Check back soon: new requirements arrive every day.'
          }
          action={
            scope === 'matched' ? (
              <Link href={href({ scope: 'all' })} className={buttonClasses({ variant: 'primary' })}>
                Browse all open leads
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {data.map((lead) => {
            const budget = budgetText(lead.budget);
            return (
              <li
                key={lead.id}
                className="flex flex-col gap-3 rounded-card bg-surface p-5 shadow-neu-raised-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="font-semibold leading-snug">
                    <Link href={`/buy-leads/${lead.id}`} className="hover:text-brand-strong">
                      {lead.title}
                    </Link>
                  </h2>
                  <span className="flex flex-wrap gap-1.5">
                    {lead.category ? <Badge>{lead.category.name}</Badge> : null}
                    {lead.unlocked ? <Badge variant="success">Unlocked</Badge> : null}
                    {lead.quoted ? <Badge variant="warning">Quoted</Badge> : null}
                  </span>
                </div>
                {lead.summary ? (
                  <p className="line-clamp-2 text-sm text-muted">{lead.summary}</p>
                ) : null}
                <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-teal">
                  {lead.quantity ? (
                    <span>
                      <span className="text-muted">Qty </span>
                      <span className="font-medium text-navy">
                        {lead.quantity} {lead.unit}
                      </span>
                    </span>
                  ) : null}
                  {budget ? (
                    <span>
                      <span className="text-muted">Budget </span>
                      <span className="font-medium text-navy">{budget}</span>
                    </span>
                  ) : null}
                  <span className="flex items-center gap-1">
                    <MapPin aria-hidden="true" className="size-3.5" />
                    {locationText(lead)}
                  </span>
                  <span className="flex items-center gap-1">
                    <CalendarClock aria-hidden="true" className="size-3.5" />
                    <time dateTime={lead.createdAt}>{timeAgo(lead.createdAt)}</time>
                  </span>
                </p>
                <div className="flex flex-wrap gap-2 border-t border-shadow-dark pt-3">
                  <Link
                    href={`/seller/quotations/new?requirementId=${lead.id}`}
                    className={buttonClasses({ variant: 'accent', size: 'sm' })}
                  >
                    <Send aria-hidden="true" className="size-4" />
                    {lead.quoted ? 'Send another quote' : 'Send Quote'}
                  </Link>
                  <Link href={`/buy-leads/${lead.id}`} className={buttonClasses({ size: 'sm' })}>
                    {lead.unlocked ? 'View buyer contact' : 'Details and unlock'}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ scope, page: p })}
      />
    </div>
  );
}
