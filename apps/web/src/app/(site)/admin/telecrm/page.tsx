import { Card, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CrmTabs } from '@/components/admin/crm/crm-tabs';
import { DayBars } from '@/components/admin/crm/crm-ui';
import { AdminHeader } from '@/components/admin/list-chrome';
import { rupees } from '@/lib/billing-format';
import { sendTelecallerToPanel } from '@/lib/crm-redirect';
import { getCrmDashboard, leadsHref } from '@/lib/crm';

export const metadata: Metadata = { title: 'Smart TeleCRM' };

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

function Stat({
  label,
  value,
  hint,
  href,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  /** Every card opens the matching filtered lead list. */
  href?: string;
  tone?: 'hot' | 'warn';
}) {
  const body = (
    <>
      <span
        className={`font-heading text-3xl font-semibold ${tone === 'hot' ? 'text-danger' : 'text-navy'}`}
      >
        {value}
      </span>
      <span className="text-sm text-teal">{label}</span>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </>
  );
  const classes =
    'flex flex-col gap-1 rounded-card bg-surface p-5 shadow-neu-raised-sm transition-shadow';
  return href ? (
    <Link href={href} className={`${classes} hover:shadow-neu-raised`}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

export default async function CrmDashboardPage() {
  await sendTelecallerToPanel('/telecaller');
  const d = await getCrmDashboard();
  const own = d.scope === 'OWN';

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Smart TeleCRM"
        description={
          own
            ? 'Your assigned leads, follow-ups and results.'
            : 'Every registration, its activity, and who to call first.'
        }
      />
      <CrmTabs active="dashboard" showTeam={!own} />

      <section aria-labelledby="leads-h" className="flex flex-col gap-3">
        <h2 id="leads-h" className="text-lg font-semibold">
          Leads
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {own ? null : (
            <Stat label="Registered customers" value={n(d.totals.customers)} hint="All accounts" />
          )}
          <Stat label="CRM leads" value={n(d.totals.leads)} href={leadsHref({ view: 'all' })} />
          <Stat
            label="New registrations today"
            value={n(d.totals.newToday)}
            href={leadsHref({ view: 'new_registrations' })}
          />
          <Stat
            label="Call first"
            value={n(d.intent.callFirst)}
            hint="Open leads to work, in priority order"
            href={leadsHref({ view: 'call_first' })}
          />
          <Stat
            label="Super hot"
            value={n(d.temperatures.superHot)}
            tone="hot"
            href={leadsHref({ view: 'super_hot' })}
          />
          <Stat label="Hot" value={n(d.temperatures.hot)} href={leadsHref({ view: 'hot' })} />
          <Stat label="Warm" value={n(d.temperatures.warm)} href={leadsHref({ view: 'warm' })} />
          <Stat label="Cold" value={n(d.temperatures.cold)} href={leadsHref({ view: 'cold' })} />
          <Stat
            label="Unscored"
            value={n(d.temperatures.unscored)}
            hint="Existing customers with no recorded activity"
            href={leadsHref({ view: 'unscored' })}
          />
          <Stat
            label="Unassigned"
            value={n(d.totals.unassigned)}
            href={leadsHref({ view: 'unassigned' })}
          />
          <Stat
            label="Converted"
            value={n(d.totals.converted)}
            hint={`${d.totals.conversionRate}% of all leads`}
            href={leadsHref({ view: 'converted' })}
          />
          <Stat
            label="Verified membership sales"
            value={rupees(d.sales.amountPaise)}
            hint={`${n(d.sales.count)} paid plan${d.sales.count === 1 ? '' : 's'}, from confirmed payments`}
          />
        </div>
      </section>

      <section aria-labelledby="intent-h" className="flex flex-col gap-3">
        <h2 id="intent-h" className="text-lg font-semibold">
          Sales opportunities
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            label="Membership interested"
            value={n(d.intent.membershipInterested)}
            href={leadsHref({ view: 'membership_interested' })}
          />
          <Stat
            label="Checkout abandoned"
            value={n(d.intent.checkoutAbandoned)}
            href={leadsHref({ view: 'checkout_abandoned' })}
          />
          <Stat
            label="Payment failed"
            value={n(d.intent.paymentFailed)}
            href={leadsHref({ view: 'payment_failed' })}
          />
          <Stat
            label="Overdue follow-ups"
            value={n(d.followUps.overdue)}
            tone={d.followUps.overdue > 0 ? 'hot' : undefined}
            hint={`${n(d.followUps.pending)} due now · ${n(d.followUps.callbacksToday)} callbacks today`}
            href={leadsHref({ view: 'overdue_followups' })}
          />
        </div>
      </section>

      <section aria-labelledby="charts-h" className="flex flex-col gap-3">
        <h2 id="charts-h" className="text-lg font-semibold">
          Last 30 days
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card elevation="raised-sm">
            <DayBars title="Registrations" points={d.charts.registrations} />
          </Card>
          <Card elevation="raised-sm">
            <DayBars title="Customer activity" points={d.charts.activity} />
          </Card>
          <Card elevation="raised-sm">
            <DayBars title="Conversions" points={d.charts.conversions} />
          </Card>
          <Card elevation="raised-sm">
            <DayBars
              title="Membership sales"
              points={d.charts.salesPaise}
              format={(value) => rupees(value)}
            />
          </Card>
        </div>
      </section>

      <section aria-labelledby="team-h" className="flex flex-col gap-3">
        <h2 id="team-h" className="text-lg font-semibold">
          {own ? 'Your results' : 'Telecalling team'}
        </h2>
        {d.executives.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title="No telecallers yet"
            description="Add team members to start assigning leads. Until then, new leads stay unassigned and admins are alerted."
          />
        ) : (
          <Table caption="Telecalling team performance">
            <THead>
              <tr>
                <Th>Executive</Th>
                <Th className="text-right">Assigned</Th>
                <Th className="text-right">Open</Th>
                <Th className="text-right">Converted</Th>
                <Th className="text-right">Overdue</Th>
              </tr>
            </THead>
            <TBody>
              {d.executives.map((e) => (
                <tr key={e.id}>
                  <Td>
                    <Link
                      href={leadsHref({ assignedToId: e.id })}
                      className="font-medium hover:text-brand-strong"
                    >
                      {e.name ?? 'Unnamed'}
                    </Link>
                  </Td>
                  <Td className="text-right">{n(e.assigned)}</Td>
                  <Td className="text-right">{n(e.open)}</Td>
                  <Td className="text-right">{n(e.converted)}</Td>
                  <Td className="text-right">{n(e.overdue)}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
      </section>
    </div>
  );
}
