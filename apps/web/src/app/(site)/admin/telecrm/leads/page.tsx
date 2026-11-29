import { Badge, Button, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Phone, PhoneCall } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BULK_FORM_ID, BulkAssignBar, SelectAllRows } from '@/components/admin/crm/crm-forms';
import { CrmTabs } from '@/components/admin/crm/crm-tabs';
import { LeadStatusBadge, TemperatureBadge } from '@/components/admin/crm/crm-ui';
import { AdminHeader } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { sendTelecallerToPanel } from '@/lib/crm-redirect';
import { timeAgo } from '@/lib/format';
import { CRM_VIEWS, getCrmLeads, getCrmMe, getCrmTeam, type CrmLeadQuery } from '@/lib/crm';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';

export const metadata: Metadata = { title: 'CRM leads' };

const VIEW_VALUES = [
  ...CRM_VIEWS.map((v) => v.view),
  'unscored',
  'unassigned',
  'converted',
  'membership_interested',
  'checkout_abandoned',
  'payment_failed',
  'overdue_followups',
] as const;
const TEMPERATURES = ['SUPER_HOT', 'HOT', 'WARM', 'COLD', 'UNSCORED'] as const;
const STATUSES = [
  'NEW',
  'CONTACTED',
  'INTERESTED',
  'FOLLOW_UP',
  'PAYMENT_PENDING',
  'CONVERTED',
  'LOST',
  'DO_NOT_CONTACT',
] as const;
const TYPES = ['BUYER', 'SELLER'] as const;
const SORTS = ['newest', 'score', 'activity'] as const;

const TITLES: Record<string, string> = {
  unscored: 'Unscored leads',
  unassigned: 'Unassigned leads',
  converted: 'Converted customers',
  membership_interested: 'Membership interested',
  checkout_abandoned: 'Checkout abandoned',
  payment_failed: 'Payment failed',
  overdue_followups: 'Overdue follow-ups',
};

const selectClass =
  'h-11 rounded-control border border-edge bg-surface px-3 text-sm text-navy shadow-neu-inset';

const dateText = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(
    new Date(iso),
  );

/** A number safe to put in a tel: link. */
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

export default async function CrmLeadsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await sendTelecallerToPanel('/telecaller/leads');
  const params = await searchParams;
  const view = enumParam(params, 'view', VIEW_VALUES) ?? 'all';
  const temperature = enumParam(params, 'temperature', TEMPERATURES);
  const status = enumParam(params, 'status', STATUSES);
  const customerType = enumParam(params, 'customerType', TYPES);
  const sort = enumParam(params, 'sort', SORTS);
  const assignedToId = textParam(params, 'assignedToId', 40);
  const q = textParam(params, 'q');
  const pageNumber = pageParam(params);

  const query: CrmLeadQuery = {
    view,
    q,
    temperature,
    status,
    customerType,
    assignedToId,
    sort,
    page: pageNumber,
    limit: 25,
  };
  const [me, { data, meta }] = await Promise.all([getCrmMe(), getCrmLeads(query)]);
  // Admins and sales managers can hand leads to an employee straight from this table.
  const canAssign = me.role === 'ADMIN' || me.role === 'SALES_MANAGER';
  const team = canAssign
    ? (await getCrmTeam())
        .filter((m) => m.isActive && m.role !== 'VIEWER')
        .map((m) => ({
          userId: m.userId,
          label: `${m.name ?? m.email} (${m.role === 'SALES_MANAGER' ? 'sales manager' : 'telecaller'})`,
        }))
    : [];

  const keep = { view, temperature, status, customerType, assignedToId, sort };
  const href = (nextPage: number) =>
    hrefWith('/admin/telecrm/leads', { ...keep, q, page: nextPage });
  const title = CRM_VIEWS.find((v) => v.view === view)?.label ?? TITLES[view] ?? 'Leads';
  const queue = view === 'call_first';

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title={title}
        description={
          queue
            ? 'Work from the top. The reason shows why each customer is here.'
            : `${new Intl.NumberFormat('en-IN').format(meta.total)} lead${meta.total === 1 ? '' : 's'}`
        }
      />
      <CrmTabs active={view} showTeam={me.scope === 'ALL'} />

      <form method="get" className="flex flex-wrap items-end gap-2" aria-label="Filter leads">
        <input type="hidden" name="view" value={view} />
        {assignedToId ? <input type="hidden" name="assignedToId" value={assignedToId} /> : null}
        <label className="flex flex-col gap-1 text-xs text-muted">
          Temperature
          <select name="temperature" defaultValue={temperature ?? ''} className={selectClass}>
            <option value="">Any</option>
            {TEMPERATURES.map((t) => (
              <option key={t} value={t}>
                {t.replace('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Status
          <select name="status" defaultValue={status ?? ''} className={selectClass}>
            <option value="">Any</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Customer
          <select name="customerType" defaultValue={customerType ?? ''} className={selectClass}>
            <option value="">Buyers and sellers</option>
            <option value="BUYER">Buyers</option>
            <option value="SELLER">Sellers</option>
          </select>
        </label>
        {queue ? null : (
          <label className="flex flex-col gap-1 text-xs text-muted">
            Sort by
            <select name="sort" defaultValue={sort ?? 'newest'} className={selectClass}>
              <option value="newest">Newest</option>
              <option value="score">Highest score</option>
              <option value="activity">Latest activity</option>
            </select>
          </label>
        )}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Name, company, email or mobile"
          aria-label="Search leads"
          className={`${selectClass} min-w-56`}
        />
        <Button type="submit">Apply</Button>
        {assignedToId || temperature || status || customerType || q ? (
          <Link
            href={hrefWith('/admin/telecrm/leads', { view })}
            className="pb-3 text-sm font-semibold text-brand-strong hover:underline"
          >
            Clear filters
          </Link>
        ) : null}
      </form>

      {data.length === 0 ? (
        <EmptyState
          icon={<PhoneCall />}
          title="No leads here"
          description={
            view === 'all' && !q
              ? 'Leads appear automatically when customers register, once the CRM is switched on.'
              : 'Try another view or clear the filters.'
          }
        />
      ) : (
        <>
          {canAssign ? (
            <BulkAssignBar
              team={team}
              total={meta.total}
              shown={data.length}
              filter={{ view, q, temperature, status, customerType, assignedToId }}
            />
          ) : null}
          <Table caption={title}>
            <THead>
              <tr>
                {canAssign ? (
                  <Th>
                    <SelectAllRows />
                  </Th>
                ) : null}
                {queue ? <Th>#</Th> : null}
                <Th>Customer</Th>
                <Th>{queue ? 'Score and why call' : 'Score and why hot'}</Th>
                <Th>Latest activity</Th>
                <Th>Owner</Th>
                <Th>Status</Th>
              </tr>
            </THead>
            <TBody>
              {data.map((lead) => (
                <tr key={lead.id} className="align-top">
                  {canAssign ? (
                    <Td>
                      <input
                        type="checkbox"
                        name="leadId"
                        value={lead.id}
                        form={BULK_FORM_ID}
                        disabled={lead.doNotContact}
                        aria-label={`Select ${lead.name ?? lead.email}`}
                        className="size-4 accent-brand"
                      />
                    </Td>
                  ) : null}
                  {queue ? <Td className="font-semibold text-navy">{lead.priority}</Td> : null}
                  <Td className="min-w-56">
                    <Link
                      href={`/admin/telecrm/leads/${lead.id}`}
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
                    <span className="block break-all text-xs text-muted">{lead.email}</span>
                    <span className="block text-xs text-muted">
                      ID {lead.customerId.slice(-8)} · registered {dateText(lead.registeredAt)}
                    </span>
                  </Td>
                  <Td className="min-w-52 max-w-72">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold">{lead.score}</span>
                      <TemperatureBadge temperature={lead.temperature} />
                    </span>
                    <span className="mt-1 block text-sm">
                      {lead.reason ?? <span className="text-muted">—</span>}
                    </span>
                    {lead.tags.length > 1 ? (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {lead.tags.map((tag) => (
                          <span
                            key={tag.tag}
                            title={tag.reason}
                            className="rounded-full bg-surface px-2 py-0.5 text-xs text-teal shadow-neu-raised-sm"
                          >
                            {tag.label}
                          </span>
                        ))}
                      </span>
                    ) : null}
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
                  <Td className="text-sm">
                    {lead.assignedTo ? (
                      <span className="block">{lead.assignedTo.name ?? 'Team member'}</span>
                    ) : (
                      <span className="block text-muted">Unassigned</span>
                    )}
                    {lead.nextFollowUpAt ? (
                      <span className="block text-xs text-muted">
                        Follow-up{' '}
                        <time dateTime={lead.nextFollowUpAt}>{timeAgo(lead.nextFollowUpAt)}</time>
                      </span>
                    ) : null}
                  </Td>
                  <Td>
                    <span className="flex flex-col items-start gap-2">
                      <LeadStatusBadge status={lead.status} />
                      {lead.phone && !lead.doNotContact ? (
                        <a
                          href={`tel:${dialable(lead.phone)}`}
                          aria-label={`Call ${lead.name ?? lead.email}`}
                          className="inline-flex items-center gap-1 rounded-control px-3 py-1.5 text-sm font-semibold text-brand-strong shadow-neu-raised-sm hover:shadow-neu-raised"
                        >
                          <Phone aria-hidden="true" className="size-4" />
                          Call
                        </a>
                      ) : null}
                    </span>
                  </Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </>
      )}
      <PageLinks page={meta.page} pageCount={meta.pageCount} hrefFor={href} />
    </div>
  );
}
