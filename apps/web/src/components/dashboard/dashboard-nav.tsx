'use client';

import { buttonClasses, cn, Drawer } from '@digimart/ui';
import { Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';

export interface DashboardNavItem {
  href: string;
  label: string;
  icon: ReactNode;
  /** Match only the exact path (for the overview item). */
  exact?: boolean;
}

function isActive(pathname: string, item: DashboardNavItem): boolean {
  const path = item.href.split('?')[0] ?? item.href;
  return item.exact ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

function NavList({ items, onNavigate }: { items: DashboardNavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium transition-shadow duration-200 [&>svg]:size-4',
                active
                  ? 'bg-surface text-brand-strong shadow-neu-inset'
                  : 'text-teal hover:text-navy hover:shadow-neu-raised-sm',
              )}
            >
              {item.icon}
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Sidebar on large screens; a "Menu" button opening a drawer on phones and tablets. */
export function DashboardNav({
  title,
  items,
  footer,
}: {
  title: string;
  items: DashboardNavItem[];
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = items.find((item) => isActive(pathname, item));
  return (
    <>
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <p className="font-semibold text-navy">
          {title}
          {current ? <span className="font-normal text-muted"> · {current.label}</span> : null}
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className={buttonClasses({ size: 'sm' })}
        >
          <Menu aria-hidden="true" className="size-4" />
          Menu
        </button>
      </div>
      <Drawer open={open} onClose={() => setOpen(false)} title={title} side="left">
        <nav aria-label={title}>
          <NavList items={items} onNavigate={() => setOpen(false)} />
        </nav>
        {footer ? <div className="mt-6">{footer}</div> : null}
      </Drawer>
      <nav
        aria-label={title}
        className="hidden rounded-card bg-surface p-4 shadow-neu-raised-sm lg:block"
      >
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wide text-muted">
          {title}
        </p>
        <NavList items={items} />
        {footer ? <div className="mt-6 px-1">{footer}</div> : null}
      </nav>
    </>
  );
}
