import { Card, EmptyState } from '@digimart/ui';
import { CalendarCheck, Phone, PhoneCall } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { TemperatureBadge } from '@/components/admin/crm/crm-ui';
import { AdminHeader } from '@/components/admin/list-chrome';
import { getCurrentUser } from '@/lib/auth/session';
import { getCrmDashboard, getCrmLeads } from '@/lib/crm';

export const metadata: Metadata = { title: 'My day' };

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

function Tile({
  label,
  value,
  hint,
  href,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  href: string;
  tone?: 'late';
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 rounded-card bg-surface p-5 shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
    >
      <span
        className={`font-heading text-3xl font-semibold ${tone === 'late' && value > 0 ? 'text-danger' : 'text-navy'}`}
      >
        {n(value)}
      </span>
      <span className="text-sm text-teal">{label}</span>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </Link>
  );
}

export default async function TelecallerHomePage() {
  const [user, dash, queue] = await Promise.all([
    getCurrentUser(),
    getCrmDashboard(),
    getCrmLeads({ view: 'call_first', limit: 8 }),
  ]);
  const me = dash.me;
  const first = user?.name?.split(' ')[0];
  const target = me?.dailyCallTarget ?? 0;
  const done = me?.callsToday ?? 0;
  const percent = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title={first ? `Hello, ${first}` : 'My day'}
        description="What needs your call today, in the order to do it."
      />

      {me ? (
        <Card elevation="raised-sm" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">Today&apos;s calls</h2>
            <span className="text-sm text-teal">{n(me.callsThisWeek)} in the last 7 days</span>
          </div>
          <p className="font-heading text-3xl font-semibold text-navy">
            {n(done)}
            {target > 0 ? (
              <span className="text-lg font-normal text-teal"> / {n(target)}</span>
            ) : null}
          </p>
          {target > 0 ? (
            <div
              role="progressbar"
              aria-label="Calls made today against your daily target"
              aria-valuemin={0}
              aria-valuemax={target}
              aria-valuenow={Math.min(done, target)}
              className="h-3 overflow-hidden rounded-full shadow-neu-inset"
            >
              <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
            </div>
          ) : null}
          <p className="text-sm text-muted">
            {target === 0
              ? 'No daily target is set for you yet.'
              : done >= target
                ? 'Target reached. Well done!'
                : `${n(target - done)} more to reach today's target.`}
          </p>
        </Card>
      ) : null}

      <section aria-labelledby="tiles-h" className="flex flex-col gap-3">
        <h2 id="tiles-h" className="sr-only">
          Your work
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Tile
            label="Not called yet"
            value={me?.toContact ?? 0}
            hint="Assigned to you, no conversation yet"
            href="/telecaller/leads?status=NEW"
          />
          <Tile
            label="Due today"
            value={dash.followUps.pending}
            hint={`${n(dash.followUps.callbacksToday)} callback${dash.followUps.callbacksToday === 1 ? '' : 's'} today`}
            href="/telecaller/follow-ups?when=today"
          />
          <Tile
            label="Overdue"
            value={dash.followUps.overdue}
            tone="late"
            hint="Late calls: do these first"
            href="/telecaller/follow-ups?when=overdue"
          />
          <Tile
            label="New today"
            value={me?.assignedToday ?? 0}
            hint="Leads given to you today"
            href="/telecaller/leads"
          />
          <Tile label="My leads" value={dash.totals.leads} href="/telecaller/leads" />
          <Tile
            label="Hot and super hot"
            value={dash.temperatures.hot + dash.temperatures.superHot}
            href="/telecaller/leads?temperature=HOT"
          />
          <Tile
            label="Converted"
            value={dash.totals.converted}
            hint={`${dash.totals.conversionRate}% of your leads`}
            href="/telecaller/leads?status=CONVERTED"
          />
        </div>
      </section>

      <section aria-labelledby="next-h" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="next-h" className="text-lg font-semibold">
            Up next
          </h2>
          <Link
            href="/telecaller/leads"
            className="text-sm font-semibold text-brand-strong hover:underline"
          >
            All my leads →
          </Link>
        </div>
        {queue.data.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck />}
            title="Nothing waiting for you"
            description="When a manager assigns you leads, they appear here in the order to call them."
          />
        ) : (
          <ol className="flex flex-col gap-3">
            {queue.data.map((lead) => (
              <li
                key={lead.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4 shadow-neu-raised-sm"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-surface text-sm font-semibold text-navy shadow-neu-inset"
                  >
                    {lead.priority}
                  </span>
                  <div className="min-w-0">
                    <Link
                      href={`/telecaller/leads/${lead.id}`}
                      className="block truncate font-medium hover:text-brand-strong"
                    >
                      {lead.name ?? lead.email}
                      {lead.companyName ? (
                        <span className="font-normal text-teal"> · {lead.companyName}</span>
                      ) : null}
                    </Link>
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{lead.score}</span>
                      <TemperatureBadge temperature={lead.temperature} />
                      {lead.reason ? <span className="text-teal">{lead.reason}</span> : null}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {lead.phone && !lead.doNotContact ? (
                    <a
                      href={`tel:${dialable(lead.phone)}`}
                      aria-label={`Call ${lead.name ?? lead.email}`}
                      className="inline-flex items-center gap-1 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white shadow-neu-raised-sm hover:shadow-neu-raised"
                    >
                      <Phone aria-hidden="true" className="size-4" />
                      Call
                    </a>
                  ) : null}
                  <Link
                    href={`/telecaller/leads/${lead.id}`}
                    className="inline-flex items-center gap-1 rounded-control px-4 py-2 text-sm font-semibold text-brand-strong shadow-neu-raised-sm hover:shadow-neu-raised"
                  >
                    <PhoneCall aria-hidden="true" className="size-4" />
                    Open
                  </Link>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
