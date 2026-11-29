import { Badge, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AddMemberForm, AutoAssignButton, MemberControls } from '@/components/admin/crm/crm-forms';
import { CrmTabs } from '@/components/admin/crm/crm-tabs';
import { AdminHeader } from '@/components/admin/list-chrome';
import { sendTelecallerToPanel } from '@/lib/crm-redirect';
import { getCrmMe, getCrmTeam, leadsHref } from '@/lib/crm';

export const metadata: Metadata = { title: 'CRM team' };

const ROLE_LABELS: Record<string, string> = {
  TELECALLER: 'Telecalling executive',
  SALES_MANAGER: 'Sales manager',
  VIEWER: 'Viewer',
};

export default async function CrmTeamPage() {
  await sendTelecallerToPanel('/telecaller');
  const me = await getCrmMe();
  // Telecallers have no team view (the API refuses it too).
  if (me.scope === 'OWN') redirect('/admin/telecrm');
  const team = await getCrmTeam();
  const admin = me.role === 'ADMIN';
  const canAssign = admin || me.role === 'SALES_MANAGER';

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Telecalling team"
        description="Who can use the CRM, what they handle today, and who gets new leads."
      />
      <CrmTabs active="team" />

      {canAssign ? <AutoAssignButton /> : null}
      {admin ? <AddMemberForm /> : null}

      {team.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No team members yet"
          description="Add telecallers so new registrations can be assigned. Until then, new leads stay unassigned and admins are alerted."
        />
      ) : (
        <Table caption="CRM team">
          <THead>
            <tr>
              <Th>Member</Th>
              <Th>Role</Th>
              <Th className="text-right">Calls today</Th>
              <Th className="text-right">Open leads</Th>
              <Th className="text-right">Converted</Th>
              <Th className="text-right">Overdue</Th>
              {admin ? <Th>Manage</Th> : null}
            </tr>
          </THead>
          <TBody>
            {team.map((m) => (
              <tr key={m.userId} className="align-top">
                <Td className="min-w-48">
                  <Link
                    href={leadsHref({ assignedToId: m.userId })}
                    className="font-medium hover:text-brand-strong"
                  >
                    {m.name ?? m.email}
                  </Link>
                  <span className="block break-all text-xs text-muted">{m.email}</span>
                  <span className="mt-1 flex gap-1">
                    {!m.isActive ? <Badge variant="danger">No access</Badge> : null}
                    {m.isActive && !m.isAvailable ? <Badge variant="warning">Away</Badge> : null}
                  </span>
                </Td>
                <Td className="text-sm">{ROLE_LABELS[m.role] ?? m.role}</Td>
                <Td className="whitespace-nowrap text-right">
                  {m.callsToday}
                  <span className="text-xs text-muted"> / {m.dailyCallTarget}</span>
                </Td>
                <Td className="text-right">{m.openLeads}</Td>
                <Td className="text-right">{m.converted}</Td>
                <Td className={`text-right ${m.overdue > 0 ? 'font-semibold text-danger' : ''}`}>
                  {m.overdue}
                </Td>
                {admin ? (
                  <Td>
                    <MemberControls
                      userId={m.userId}
                      role={m.role}
                      isActive={m.isActive}
                      isAvailable={m.isAvailable}
                    />
                  </Td>
                ) : null}
              </tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
