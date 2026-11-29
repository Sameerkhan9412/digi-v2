import { FilterTabs } from '@/components/admin/list-chrome';
import { CRM_VIEWS, leadsHref } from '@/lib/crm-constants';

/** The Smart TeleCRM menu: dashboard, lead views, follow-ups, calls and the team. */
export function CrmTabs({ active, showTeam = true }: { active: string; showTeam?: boolean }) {
  const tab = (label: string, href: string, key: string) => ({
    label,
    href,
    active: active === key,
  });
  return (
    <FilterTabs
      label="Smart TeleCRM"
      tabs={[
        tab('Dashboard', '/admin/telecrm', 'dashboard'),
        ...CRM_VIEWS.map((item) => tab(item.label, leadsHref({ view: item.view }), item.view)),
        tab("Today's follow-ups", '/admin/telecrm/follow-ups?when=today', 'fu-today'),
        tab('Upcoming', '/admin/telecrm/follow-ups?when=upcoming', 'fu-upcoming'),
        tab('Overdue', '/admin/telecrm/follow-ups?when=overdue', 'fu-overdue'),
        tab('Callbacks', '/admin/telecrm/follow-ups?when=callbacks', 'fu-callbacks'),
        tab('Calling history', '/admin/telecrm/calls', 'calls'),
        ...(showTeam ? [tab('Team', '/admin/telecrm/team', 'team')] : []),
      ]}
    />
  );
}
