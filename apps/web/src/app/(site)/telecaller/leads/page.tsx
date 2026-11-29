import { Badge, Button, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { ListChecks, Phone } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LeadStatusBadge, TemperatureBadge } from '@/components/admin/crm/crm-ui';
import { AdminHeader, FilterTabs } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { getCrmLeads, getCrmMe } from '@/lib/crm';
import { timeAgo } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';

export const metadata: Metadata = { title: 'My leads' };

const STATUSES = [
  'NEW',
  'CONTACTED',
  'INTERESTED',
  'FOLLOW_UP',
  'PAYMENT_PENDING',
  'CONVERTED',
  'LOST',
] as const;
const TEMPERATURES = ['SUPER_HOT', 'HOT', 'WARM', 'COLD', 'UNSCORED'] as const;
const SORTS = ['priority', 'newest', 'score', 'activity'] as const;

const TABS: { label: string; status: (typeof STATUSES)[number] | undefined }[] = [
  { label: 'All', status: undefined },
  { label: 'Not called yet', status: 'NEW' },
  { label: 'Follow-up', status: 'FOLLOW_UP' },
  { label: 'Interested', status: 'INTERESTED' },
  { label: 'Payment pending', status: 'PAYMENT_PENDING' },
  { label: 'Converted', status: 'CONVERTED' },
  { label: 'Lost', status: 'LOST' },
];

const selectClass =
  'h-11 rounded-control border border-edge bg-surface px-3 text-sm text-navy shadow-neu-inset';
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

export default async function TelecallerLeadsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const status = enumParam(params, 'status', STATUSES);
  const temperature = enumParam(params, 'temperature', TEMPERATURES);
  const sort = enumParam(params, 'sort', SORTS) ?? 'priority';
  const q = textParam(params, 'q');
  const pageNumber = pageParam(params);
  const me = await getCrmMe();
  // A telecaller's API scope is already "their own leads"; managers and admins use the panel for
  // the leads assigned to them personally.
  const view = me.scope === 'OWN' ? (sort === 'priority' ? 'call_first' : 'all') : 'mine';
  const { data, meta } = await getCrmLeads({
    view: view === 'call_first' && (status || temperature || q) ? 'all' : view,
    status,
    temperature,
    q,
    sort: sort === 'priority' ? undefined : sort,
    page: pageNumber,
    limit: 25,
  });
  const keep = { status, temperature, sort: sort === 'priority' ? undefined : sort };
  const href = (extra: Record<string, string | number | undefined>) =>
    hrefWith('/telecaller/leads', { ...keep, q, ...extra });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="My leads"
        description={`${new Intl.NumberFormat('en-IN').format(meta.total)} assigned to you.`}
      />
      <FilterTabs
        label="Filter my leads by status"
        tabs={TABS.map((tab) => ({
          label: tab.label,
          href: hrefWith('/telecaller/leads', { status: tab.status, temperature, q }),
          active: tab.status === status,
        }))}
      />

      <form method="get" className="flex flex-wrap items-end gap-2" aria-label="Filter my leads">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <label className="flex flex-col gap-1 text-xs text-muted">
          Temperature
          <select name="temperature" defaultValue={temperature ?? ''} className={selectClass}>
            <option value="">Any</option>
            <option value="SUPER_HOT">Super hot</option>
            <option value="HOT">Hot</option>
            <option value="WARM">Warm</option>
            <option value="COLD">Cold</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Sort by
          <select name="sort" defaultValue={sort} className={selectClass}>
            <option value="priority">Who to call first</option>
            <option value="newest">Newest</option>
            <option value="score">Highest score</option>
            <option value="activity">Latest activity</option>
          </select>
        </label>
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Name, company, email or mobile"
          aria-label="Search my leads"
          className={`${selectClass} min-w-56`}
        />
        <Button type="submit">Apply</Button>
        {temperature || q ? (
          <Link
            href={hrefWith('/telecaller/leads', { status })}
            className="pb-3 text-sm font-semibold text-brand-strong hover:underline"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {data.length === 0 ? (
        <EmptyState
          icon={<ListChecks />}
          title="No leads here"
          description={
            status || temperature || q
              ? 'Try another filter.'
              : 'When a manager assigns you leads, they appear here.'
          }
        />
      ) : (
        <Table caption="My leads">
          <THead>
            <tr>
              <Th>Customer</Th>
              <Th>Score and why</Th>
              <Th>Latest activity</Th>
              <Th>Next call</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((lead) => (
              <tr key={lead.id} className="align-top">
                <Td className="min-w-56">
                  <Link
                    href={`/telecaller/leads/${lead.id}`}
                    className="block font-medium hover:text-brand-strong"
                  >
                    {lead.name ?? lead.email}
                  </Link>
                  {lead.companyName ? (
                    <span className="block text-xs text-teal">{lead.companyName}</span>
                  ) : null}
                  <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                    <Badge variant="neutral">
                      {lead.customerType === 'SELLER' ? 'Seller' : 'Buyer'}
                    </Badge>
                    {lead.membership ? <Badge variant="gold">{lead.membership}</Badge> : null}
                    {lead.city ? <span>{lead.city}</span> : null}
                  </span>
                  {lead.phone ? <span className="mt-1 block text-sm">{lead.phone}</span> : null}
                </Td>
                <Td className="min-w-52 max-w-72">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{lead.score}</span>
                    <TemperatureBadge temperature={lead.temperature} />
                  </span>
                  <span className="mt-1 block text-sm">
                    {lead.reason ?? <span className="text-muted">—</span>}
                  </span>
                </Td>
                <Td className="text-sm">
                  {lead.latestActivity ? (
                    <>
                      <span className="block">{lead.latestActivity.label}</span>
                      {lead.lastActivityAt ? (
                        <time dateTime={lead.lastActivityAt} className="text-xs text-muted">
                          {timeAgo(lead.lastActivityAt)}
                        </time>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-muted">No activity yet</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-sm">
                  {lead.nextFollowUpAt ? (
                    <time dateTime={lead.nextFollowUpAt}>{timeAgo(lead.nextFollowUpAt)}</time>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
                <Td>
                  <LeadStatusBadge status={lead.status} />
                </Td>
                <Td>
                  <span className="flex flex-col items-start gap-2">
                    {lead.phone && !lead.doNotContact ? (
                      <a
                        href={`tel:${dialable(lead.phone)}`}
                        aria-label={`Call ${lead.name ?? lead.email}`}
                        className="inline-flex items-center gap-1 rounded-control bg-brand px-3 py-1.5 text-sm font-semibold text-white shadow-neu-raised-sm hover:shadow-neu-raised"
                      >
                        <Phone aria-hidden="true" className="size-4" />
                        Call
                      </a>
                    ) : null}
                    <Link
                      href={`/telecaller/leads/${lead.id}`}
                      className="text-sm font-semibold text-brand-strong hover:underline"
                    >
                      Open
                    </Link>
                  </span>
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
      <PageLinks page={meta.page} pageCount={meta.pageCount} hrefFor={(p) => href({ page: p })} />
    </div>
  );
}
