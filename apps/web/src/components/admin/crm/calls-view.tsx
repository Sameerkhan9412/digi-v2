import { Button, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { PhoneCall } from 'lucide-react';
import Link from 'next/link';
import { AdminHeader } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import type { ReactNode } from 'react';
import { CALL_OUTCOMES, type CrmMe, getCrmCalls, getCrmMe, outcomeLabel } from '@/lib/crm';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';

const OUTCOMES = CALL_OUTCOMES.map(([key]) => key);
const dayParam = (params: SearchParams, key: string) => {
  const value = textParam(params, key, 10);
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
};

const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));

const selectClass =
  'h-11 rounded-control border border-edge bg-surface px-3 text-sm text-navy shadow-neu-inset';

export async function CallsView({
  searchParams,
  leadBase,
  listBase,
  tabs,
}: {
  searchParams: Promise<SearchParams>;
  /** Where a customer's page lives, e.g. /admin/telecrm/leads. */
  leadBase: string;
  /** Where this list lives, so filters and paging link back to it. */
  listBase: string;
  /** The navigation shown above the list. */
  tabs: (context: { me: CrmMe; filtered: boolean }) => ReactNode;
}) {
  const params = await searchParams;
  const outcome = enumParam(params, 'outcome', OUTCOMES);
  const from = dayParam(params, 'from');
  const to = dayParam(params, 'to');
  const pageNumber = pageParam(params);
  const [me, { data, meta }] = await Promise.all([
    getCrmMe(),
    getCrmCalls({ outcome, from, to, page: pageNumber, limit: 25 }),
  ]);
  const href = (p: number) => hrefWith(listBase, { outcome, from, to, page: p });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Calling history"
        description={`${meta.total} call${meta.total === 1 ? '' : 's'}${
          me.scope === 'OWN' ? ' made by you' : ''
        }. Only calls a person recorded appear here.`}
      />
      {tabs({ me, filtered: Boolean(outcome || from || to) })}

      <form method="get" className="flex flex-wrap items-end gap-2" aria-label="Filter calls">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Outcome
          <select name="outcome" defaultValue={outcome ?? ''} className={selectClass}>
            <option value="">Any</option>
            {CALL_OUTCOMES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          From
          <input type="date" name="from" defaultValue={from} className={selectClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          To
          <input type="date" name="to" defaultValue={to} className={selectClass} />
        </label>
        <Button type="submit">Apply</Button>
        {outcome || from || to ? (
          <Link
            href={listBase}
            className="pb-3 text-sm font-semibold text-brand-strong hover:underline"
          >
            Clear filters
          </Link>
        ) : null}
      </form>

      {data.length === 0 ? (
        <EmptyState
          icon={<PhoneCall />}
          title="No calls recorded"
          description="Open a customer and use Log a call after each conversation."
        />
      ) : (
        <Table caption="Calling history">
          <THead>
            <tr>
              <Th>When</Th>
              <Th>Customer</Th>
              <Th>Outcome</Th>
              <Th>Notes</Th>
              <Th>Caller</Th>
            </tr>
          </THead>
          <TBody>
            {data.map((c) => (
              <tr key={c.id} className="align-top">
                <Td className="whitespace-nowrap text-sm">
                  <time dateTime={c.calledAt}>{dateTime(c.calledAt)}</time>
                  {c.durationSeconds !== null ? (
                    <span className="block text-xs text-muted">
                      {Math.round(c.durationSeconds / 60)} min
                    </span>
                  ) : null}
                </Td>
                <Td className="min-w-44">
                  <Link
                    href={`${leadBase}/${c.lead.id}`}
                    className="font-medium hover:text-brand-strong"
                  >
                    {c.lead.name ?? 'Customer'}
                  </Link>
                  {c.lead.companyName ? (
                    <span className="block text-xs text-teal">{c.lead.companyName}</span>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap text-sm font-semibold">
                  {outcomeLabel(c.outcome)}
                </Td>
                <Td className="max-w-80 text-sm">
                  {c.customerResponse ?? c.notes ?? <span className="text-muted">—</span>}
                  {c.nextFollowUpAt ? (
                    <span className="block text-xs text-muted">
                      Call again {dateTime(c.nextFollowUpAt)}
                    </span>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap text-sm">{c.caller?.name ?? 'Team member'}</Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
      <PageLinks page={meta.page} pageCount={meta.pageCount} hrefFor={href} />
    </div>
  );
}
