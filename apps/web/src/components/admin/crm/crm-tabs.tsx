import { FilterTabs } from '@/components/admin/list-chrome';
import { CRM_VIEWS, leadsHref } from '@/lib/crm';

/** The Smart TeleCRM menu: Dashboard plus the ready-made lead views. */
export function CrmTabs({ active }: { active: string }) {
  return (
    <FilterTabs
      label="Smart TeleCRM"
      tabs={[
        { label: 'Dashboard', href: '/admin/telecrm', active: active === 'dashboard' },
        ...CRM_VIEWS.map((item) => ({
          label: item.label,
          href: leadsHref({ view: item.view }),
          active: active === item.view,
        })),
      ]}
    />
  );
}
