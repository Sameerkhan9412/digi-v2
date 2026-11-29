import { Badge, Card } from '@digimart/ui';
import { ArrowLeft, Phone } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AssignForm,
  FollowUpButtons,
  FollowUpForm,
  LogCallForm,
  NoteForm,
  StatusForm,
} from '@/components/admin/crm/crm-forms';
import { LeadStatusBadge, TemperatureBadge } from '@/components/admin/crm/crm-ui';
import { DetailList } from '@/components/admin/list-chrome';
import { rupees } from '@/lib/billing-format';
import { getCrmLead, getCrmTeam, outcomeLabel } from '@/lib/crm';
import { timeAgo } from '@/lib/format';

const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
const date = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(
    new Date(iso),
  );
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');
const words = (value: string) => value.toLowerCase().replace(/_/g, ' ');

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card elevation="raised-sm" className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-muted">{children}</p>
);

/**
 * The customer profile and everything a caller does on it. Shared by the admin CRM and the
 * telecalling panel; `back` is where the "back" link goes.
 */
export async function LeadView({
  id,
  back,
}: {
  id: string;
  back: { href: string; label: string };
}) {
  const d = await getCrmLead(id);
  if (!d) notFound();
  const { lead, customer, company } = d;
  const team = d.permissions.canAssign
    ? (await getCrmTeam())
        .filter((m) => m.isActive && m.role !== 'VIEWER')
        .map((m) => ({ userId: m.userId, label: `${m.name ?? m.email} (${words(m.role)})` }))
    : [];
  const openFollowUps = d.followUps.filter((f) => f.status === 'OPEN');

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={back.href}
        className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-brand-strong hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {back.label}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{customer.name ?? customer.email}</h1>
          {lead.companyName ? <p className="text-teal">{lead.companyName}</p> : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{lead.score}</span>
            <TemperatureBadge temperature={lead.temperature} />
            <LeadStatusBadge status={lead.status} />
            <Badge variant="neutral">{lead.customerType === 'SELLER' ? 'Seller' : 'Buyer'}</Badge>
            {d.membership.current ? (
              <Badge variant="gold">{d.membership.current.plan}</Badge>
            ) : null}
            {lead.doNotContact ? <Badge variant="danger">Do not contact</Badge> : null}
          </div>
          {lead.reason ? <p className="mt-2 max-w-prose text-sm">{lead.reason}</p> : null}
        </div>
        {lead.phone && !lead.doNotContact ? (
          <a
            href={`tel:${dialable(lead.phone)}`}
            className="inline-flex items-center gap-2 rounded-control bg-brand px-5 py-3 font-semibold text-white shadow-neu-raised-sm hover:shadow-neu-raised"
          >
            <Phone aria-hidden="true" className="size-5" />
            Call {lead.phone}
          </a>
        ) : null}
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Section title="Why this customer">
            {d.tags.length === 0 ? (
              <Empty>No signals yet.</Empty>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {d.tags.map((tag) => (
                  <li key={tag.tag}>
                    <span className="font-semibold">{tag.label}</span>
                    <span className="text-teal"> — {tag.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <div className="grid gap-5 md:grid-cols-2">
            <Section title="Contact">
              <DetailList
                items={[
                  ['Email', customer.email],
                  ['Mobile', customer.phone],
                  ['Email verified', customer.emailVerified ? 'Yes' : 'No'],
                  ['Registered', dateTime(customer.registeredAt)],
                  ['Last sign-in', customer.lastLoginAt ? timeAgo(customer.lastLoginAt) : null],
                  ['Account', customer.blocked ? 'Blocked' : 'Active'],
                ]}
              />
            </Section>
            <Section title="Business">
              {company ? (
                <DetailList
                  items={[
                    ['Company', company.name],
                    ['Type', words(company.businessType)],
                    ['Location', `${company.city}, ${company.state}`],
                    ['GST', company.gstNumber],
                    [
                      'Status',
                      `${words(company.status)}${company.isVerified ? ', verified' : ''}${company.isExporter ? ', exporter' : ''}`,
                    ],
                    [
                      'Products',
                      `${company.products.total} (${company.products.active} live, ${company.products.pending} in review, ${company.products.draft} draft)`,
                    ],
                  ]}
                />
              ) : (
                <Empty>No business profile yet.</Empty>
              )}
              {company && company.recentProducts.length > 0 ? (
                <ul className="text-sm text-teal">
                  {company.recentProducts.map((p) => (
                    <li key={p.id}>
                      {p.name} <span className="text-muted">· {words(p.status)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <Section title="Membership and payments">
              <DetailList
                items={[
                  [
                    'Current plan',
                    d.membership.current
                      ? `${d.membership.current.plan}, until ${date(d.membership.current.endsAt)}`
                      : 'Free',
                  ],
                  ['Failed or abandoned checkouts', String(d.membership.failedOrAbandoned)],
                ]}
              />
              {d.membership.payments.length === 0 ? (
                <Empty>No confirmed payments.</Empty>
              ) : (
                <ul className="divide-y divide-edge/60 text-sm">
                  {d.membership.payments.map((p) => (
                    <li key={p.id} className="flex justify-between gap-3 py-2">
                      <span>
                        {p.description}
                        <span className="block text-xs text-muted">
                          {date(p.paidAt)}
                          {p.method ? ` · ${p.method}` : ''}
                        </span>
                      </span>
                      <span className="font-semibold">{rupees(p.amountPaise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Buying activity">
              <DetailList
                items={[
                  ['Requirements posted', String(d.buying.requirements)],
                  ['Enquiries sent', String(d.buying.enquiries)],
                ]}
              />
              {d.buying.recent.length > 0 ? (
                <ul className="text-sm text-teal">
                  {d.buying.recent.map((r) => (
                    <li key={`${r.kind}-${r.id}`}>
                      {r.title} <span className="text-muted">· {timeAgo(r.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {d.logins.length > 0 ? (
                <p className="text-xs text-muted">
                  Recent sign-ins:{' '}
                  {d.logins.map((l) => `${timeAgo(l.at)} (${words(l.platform)})`).join(', ')}
                </p>
              ) : null}
            </Section>
          </div>

          <Section title="Activity timeline">
            {d.timeline.length === 0 ? (
              <Empty>No activity recorded yet.</Empty>
            ) : (
              <ol className="divide-y divide-edge/60 text-sm">
                {d.timeline.map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between gap-3 py-2">
                    <span>
                      {a.label}
                      <time dateTime={a.occurredAt} className="block text-xs text-muted">
                        {dateTime(a.occurredAt)}
                      </time>
                    </span>
                    <span className={a.points < 0 ? 'text-danger' : 'text-teal'}>
                      {a.points > 0 ? `+${a.points}` : a.points} pts
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title={`Score breakdown (total ${lead.score}, last 30 days)`}>
            {d.scoreEntries.length === 0 ? (
              <Empty>No scored activity in the last 30 days.</Empty>
            ) : (
              <ul className="divide-y divide-edge/60 text-sm">
                {d.scoreEntries.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3 py-2">
                    <span>{e.reason}</span>
                    <span className="whitespace-nowrap text-muted">{date(e.occurredAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Calls">
            {d.calls.length === 0 ? (
              <Empty>No calls yet.</Empty>
            ) : (
              <ul className="divide-y divide-edge/60 text-sm">
                {d.calls.map((c) => (
                  <li key={c.id} className="py-3">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">{outcomeLabel(c.outcome)}</span>
                      <span className="text-xs text-muted">
                        {dateTime(c.calledAt)} · {c.caller?.name ?? 'Team member'}
                        {c.durationSeconds !== null
                          ? ` · ${Math.round(c.durationSeconds / 60)} min`
                          : ''}
                      </span>
                    </span>
                    {c.interest ? (
                      <span className="block text-xs text-muted">
                        Interest: {words(c.interest)}
                      </span>
                    ) : null}
                    {c.customerResponse ? (
                      <span className="block">{c.customerResponse}</span>
                    ) : null}
                    {c.requirements ? (
                      <span className="block text-teal">Needs: {c.requirements}</span>
                    ) : null}
                    {c.notes ? <span className="block text-teal">{c.notes}</span> : null}
                    {c.nextFollowUpAt ? (
                      <span className="block text-xs text-muted">
                        Call again {dateTime(c.nextFollowUpAt)}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Notes">
            {d.notes.length === 0 ? (
              <Empty>No notes yet.</Empty>
            ) : (
              <ul className="divide-y divide-edge/60 text-sm">
                {d.notes.map((n) => (
                  <li key={n.id} className="py-3">
                    <span className="block whitespace-pre-wrap">{n.body}</span>
                    <span className="text-xs text-muted">
                      {n.author?.name ?? 'Team member'} · {dateTime(n.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="History">
            <ul className="flex flex-col gap-1 text-sm text-teal">
              {d.statusHistory.map((s) => (
                <li key={s.id}>
                  {dateTime(s.createdAt)}: {s.from ? `${words(s.from)} to ` : ''}
                  {words(s.to)}
                  {s.by ? ` by ${s.by}` : ''}
                  {s.reason ? ` (${s.reason})` : ''}
                </li>
              ))}
              {d.assignments.map((a) => (
                <li key={a.id}>
                  {dateTime(a.createdAt)}: {a.to ? `assigned to ${a.to}` : 'unassigned'}
                  {a.from ? ` (was ${a.from})` : ''}
                  {a.by ? ` by ${a.by}` : ''}
                  {a.reason ? `: ${a.reason}` : ''}
                </li>
              ))}
              {d.statusHistory.length === 0 && d.assignments.length === 0 ? (
                <li className="text-muted">Nothing yet.</li>
              ) : null}
            </ul>
          </Section>
        </div>

        <aside className="flex flex-col gap-5">
          <Card elevation="raised-sm" className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Follow-ups</h2>
            <p className="text-sm text-teal">
              Owner: {lead.assignedTo ? (lead.assignedTo.name ?? 'Team member') : 'Unassigned'}
            </p>
            {openFollowUps.length === 0 ? (
              <Empty>Nothing scheduled.</Empty>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {openFollowUps.map((f) => (
                  <li key={f.id} className="flex flex-col gap-2">
                    <span>
                      <span className="font-semibold">
                        {f.kind === 'CALLBACK'
                          ? 'Callback'
                          : f.kind === 'FIRST_CONTACT'
                            ? 'First contact'
                            : 'Follow-up'}
                      </span>
                      <span className="block text-xs text-muted">Due {dateTime(f.dueAt)}</span>
                      {f.note ? <span className="block text-teal">{f.note}</span> : null}
                    </span>
                    {d.permissions.canWrite ? <FollowUpButtons id={f.id} /> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {d.permissions.canWrite ? (
            lead.doNotContact ? (
              <>
                <NoteForm leadId={lead.id} />
                {d.permissions.canAssign ? (
                  <StatusForm leadId={lead.id} current={lead.status} />
                ) : null}
              </>
            ) : (
              <>
                <LogCallForm leadId={lead.id} />
                <NoteForm leadId={lead.id} />
                <FollowUpForm leadId={lead.id} />
                <StatusForm leadId={lead.id} current={lead.status} />
              </>
            )
          ) : (
            <Empty>Your role can view this customer but not change it.</Empty>
          )}
          {d.permissions.canAssign ? (
            <AssignForm leadId={lead.id} current={lead.assignedTo?.id ?? null} team={team} />
          ) : null}
        </aside>
      </div>
    </div>
  );
}
