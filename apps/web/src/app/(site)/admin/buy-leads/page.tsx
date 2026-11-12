import { Badge, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { ClipboardList } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs, ListSearch } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getAdminRequirements } from '@/lib/admin';
import { budgetText, locationText, timeAgo } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';
import { LeadActions } from './lead-actions';

export const metadata: Metadata = { title: 'Buy leads' };

const STATUSES = ['PENDING', 'OPEN', 'CLOSED', 'SPAM'] as const;
const TABS = [
  { status: 'PENDING', label: 'Awaiting approval' },
  { status: 'OPEN', label: 'Open' },
  { status: 'CLOSED', label: 'Closed' },
  { status: 'SPAM', label: 'Spam' },
  { status: undefined, label: 'All' },
] as const;

export default async function AdminBuyLeadsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const status = enumParam(params, 'status', STATUSES);
  const q = textParam(params, 'q');
  const page = pageParam(params);
  const [{ data, meta }, pending] = await Promise.all([
    getAdminRequirements({
      status,
      q,
      page,
      limit: 20,
      sort: status === 'PENDING' ? 'oldest' : 'newest',
    }),
    getAdminRequirements({ status: 'PENDING', limit: 1 }),
  ]);
  const href = (next: { status?: string; page?: number }) =>
    hrefWith('/admin/buy-leads', { status: next.status, q, page: next.page });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Buy leads"
        description="Guest requirements wait here until approved. Signed-in buyers' requirements go live at once."
      />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <FilterTabs
          label="Filter buy leads by status"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: href({ status: tab.status }),
            active: tab.status === status,
            count: tab.status === 'PENDING' ? pending.meta.total : undefined,
          }))}
        />
        <ListSearch
          label="Search buy leads"
          placeholder="Title, contact name, email or city"
          value={q}
          keep={{ status }}
        />
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={status === 'PENDING' && !q ? 'No buy leads waiting' : 'No buy leads match'}
          description="Try another search or status."
        />
      ) : (
        <Table caption="Buy leads">
          <THead>
            <tr>
              <Th>Requirement</Th>
              <Th>Contact</Th>
              <Th>Status</Th>
              <Th className="text-right">Quotes</Th>
              <Th>Posted</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((lead) => {
              const details = [
                lead.quantity ? `${lead.quantity} ${lead.unit ?? ''}`.trim() : null,
                budgetText(lead.budget),
                locationText(lead) || null,
                lead.category?.name,
              ].filter(Boolean);
              return (
                <tr key={lead.id} className="align-top">
                  <Td className="min-w-72">
                    {lead.status === 'OPEN' ? (
                      <Link
                        href={`/buy-leads/${lead.id}`}
                        className="font-medium hover:text-brand-strong"
                      >
                        {lead.title}
                      </Link>
                    ) : (
                      <span className="font-medium">{lead.title}</span>
                    )}
                    {details.length > 0 ? (
                      <span className="block text-xs text-teal">{details.join(' · ')}</span>
                    ) : null}
                    {lead.description ? (
                      <span className="mt-1 line-clamp-3 block max-w-prose text-xs text-muted">
                        {lead.description}
                      </span>
                    ) : null}
                    {lead.attachmentCount > 0 ? (
                      <span className="block text-xs text-muted">
                        {lead.attachmentCount} attachment(s)
                      </span>
                    ) : null}
                  </Td>
                  <Td>
                    <span className="block">{lead.contactName}</span>
                    <span className="block text-xs text-muted">{lead.contactEmail}</span>
                    {lead.contactPhone ? (
                      <span className="block text-xs text-muted">{lead.contactPhone}</span>
                    ) : null}
                    {lead.buyer ? null : <Badge variant="warning">Guest</Badge>}
                  </Td>
                  <Td>
                    <StatusBadge kind="lead" status={lead.status} />
                  </Td>
                  <Td className="text-right">{lead.quotationCount}</Td>
                  <Td className="whitespace-nowrap text-muted">
                    <time dateTime={lead.createdAt}>{timeAgo(lead.createdAt)}</time>
                  </Td>
                  <Td>
                    <LeadActions id={lead.id} status={lead.status} />
                  </Td>
                </tr>
              );
            })}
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
