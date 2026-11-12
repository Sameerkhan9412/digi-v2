import { Button, cn, Input } from '@digimart/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Page title row for admin screens. */
export function AdminHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? <p className="mt-1 text-teal">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export interface FilterTab {
  label: string;
  href: string;
  active: boolean;
  /** Optional count badge, e.g. the size of a moderation queue. */
  count?: number;
}

/** Status filter as real links (works without JS; the URL is shareable). */
export function FilterTabs({ label, tabs }: { label: string; tabs: FilterTab[] }) {
  return (
    <nav aria-label={label} className="max-w-full overflow-x-auto">
      <ul className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
        {tabs.map((tab) => (
          <li key={tab.label}>
            <Link
              href={tab.href}
              aria-current={tab.active ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium',
                tab.active
                  ? 'bg-surface text-navy shadow-neu-raised-sm'
                  : 'text-teal hover:text-navy',
              )}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 ? (
                <span className="rounded-full bg-warning px-2 text-xs font-semibold text-navy">
                  {new Intl.NumberFormat('en-IN').format(tab.count)}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** GET search form that keeps the other filters as hidden fields. */
export function ListSearch({
  label,
  placeholder,
  value,
  keep,
  children,
}: {
  label: string;
  placeholder: string;
  value?: string;
  /** Filters to carry over (page is always reset). */
  keep?: Record<string, string | undefined>;
  /** Extra controls, e.g. a role select. */
  children?: ReactNode;
}) {
  return (
    <form method="get" role="search" className="flex flex-wrap items-end gap-2">
      {Object.entries(keep ?? {}).map(([key, val]) =>
        val ? <input key={key} type="hidden" name={key} value={val} /> : null,
      )}
      {children}
      <Input
        label={label}
        hideLabel
        name="q"
        defaultValue={value}
        placeholder={placeholder}
        leftIcon={<Search aria-hidden="true" className="size-4" />}
      />
      <Button type="submit">Search</Button>
    </form>
  );
}

/** Label/value rows for detail panels (flat, with dividers). */
export function DetailList({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-edge/60 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(7rem,40%)_1fr] gap-3 py-2">
          <dt className="text-muted">{label}</dt>
          <dd className="min-w-0 break-words text-navy">
            {value === null || value === undefined || value === '' ? (
              <span className="text-muted">—</span>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
