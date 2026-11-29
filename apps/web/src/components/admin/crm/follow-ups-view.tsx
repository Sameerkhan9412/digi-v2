import { Badge, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { CalendarClock, Phone } from 'lucide-react';
import Link from 'next/link';
import { FollowUpButtons } from '@/components/admin/crm/crm-forms';
import { TemperatureBadge } from '@/components/admin/crm/crm-ui';
import { AdminHeader } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import type { ReactNode } from 'react';
import { type CrmMe, getCrmFollowUps, getCrmMe } from '@/lib/crm';
import { timeAgo } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams } from '@/lib/list-params';

const WHEN = ['today', 'upcoming', 'overdue', 'callbacks'] as const;
const TITLES = {
  today: ["Today's follow-ups", 'Calls and tasks due today.'],
  upcoming: ['Upcoming follow-ups', 'Scheduled for tomorrow and later.'],
  overdue: ['Overdue follow-ups', 'These are late: call them first.'],
  callbacks: ['Callback management', 'Customers who asked to be called back.'],
} as const;

const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

export async function FollowUpsView({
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
  tabs: (context: { me: CrmMe; when: string }) => ReactNode;
}) {
  const params = await searchParams;
  const when = enumParam(params, 'when', WHEN) ?? 'today';
  const pageNumber = pageParam(params);
  const [me, { data, meta }] = await Promise.all([
    getCrmMe(),
    getCrmFollowUps({ when, page: pageNumber, limit: 25 }),
  ]);
  const [title, description] = TITLES[when];
  const now = Date.now();

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader title={title} description={`${description} ${meta.total} open.`} />
      {tabs({ me, when })}

      {data.length === 0 ? (
        <EmptyState
          icon={<CalendarClock />}
          title="Nothing here"
          description="New follow-ups appear when you log a call or schedule one on a customer."
        />
      ) : (
        <Table caption={title}>
          <THead>
            <tr>
              <Th>Due</Th>
              <Th>Customer</Th>
              <Th>Task</Th>
              <Th>Owner</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((f) => {
              const late = new Date(f.dueAt).getTime() < now;
              return (
                <tr key={f.id} className="align-top">
                  <Td className="whitespace-nowrap text-sm">
                    <time dateTime={f.dueAt} className={late ? 'font-semibold text-danger' : ''}>
                      {dateTime(f.dueAt)}
                    </time>
                    <span className="block text-xs text-muted">{timeAgo(f.dueAt)}</span>
                  </Td>
                  <Td className="min-w-48">
                    <Link
                      href={`${leadBase}/${f.lead.id}`}
                      className="font-medium hover:text-brand-strong"
                    >
                      {f.lead.name ?? 'Customer'}
                    </Link>
                    {f.lead.companyName ? (
                      <span className="block text-xs text-teal">{f.lead.companyName}</span>
                    ) : null}
                    <span className="mt-1 flex items-center gap-2 text-xs">
                      <span className="font-semibold">{f.lead.score}</span>
                      <TemperatureBadge temperature={f.lead.temperature} />
                    </span>
                  </Td>
                  <Td className="text-sm">
                    <Badge variant={f.kind === 'CALLBACK' ? 'warning' : 'neutral'}>
                      {f.kind === 'CALLBACK'
                        ? 'Callback'
                        : f.kind === 'FIRST_CONTACT'
                          ? 'First contact'
                          : 'Follow-up'}
                    </Badge>
                    {f.note ? <span className="mt-1 block text-teal">{f.note}</span> : null}
                  </Td>
                  <Td className="whitespace-nowrap text-sm">
                    {f.assignee?.name ?? <span className="text-muted">Unassigned</span>}
                  </Td>
                  <Td>
                    <span className="flex flex-col items-start gap-2">
                      {f.lead.phone ? (
                        <a
                          href={`tel:${dialable(f.lead.phone)}`}
                          aria-label={`Call ${f.lead.name ?? 'customer'}`}
                          className="inline-flex items-center gap-1 rounded-control px-3 py-1.5 text-sm font-semibold text-brand-strong shadow-neu-raised-sm hover:shadow-neu-raised"
                        >
                          <Phone aria-hidden="true" className="size-4" />
                          Call
                        </a>
                      ) : null}
                      <FollowUpButtons id={f.id} />
                    </span>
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
        hrefFor={(p) => hrefWith(listBase, { when, page: p })}
      />
    </div>
  );
}
