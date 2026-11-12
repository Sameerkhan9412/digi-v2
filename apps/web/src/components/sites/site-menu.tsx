'use client';

import { buttonClasses, cn } from '@digimart/ui';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import type { NavItem } from './types';

/** The visible path: strips the internal /_sites/<host> prefix a rewrite may expose. */
export function visiblePath(pathname: string | null): string {
  const path = pathname ?? '/';
  const match = /^\/_sites\/[^/]+(\/.*)?$/.exec(path);
  return match ? (match[1] ?? '/') : path;
}

function isActive(href: string, path: string): boolean {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}

/**
 * Site navigation: a row of links from md up, a toggle menu below it. The current page is
 * marked with aria-current; templates style it through `linkClass`.
 */
export function SiteMenu({
  nav,
  linkClass,
  cta,
  ctaVariant = 'accent',
}: {
  nav: NavItem[];
  linkClass: string;
  cta?: NavItem;
  ctaVariant?: 'accent' | 'primary' | 'neutral';
}) {
  const path = visiblePath(usePathname());
  const [open, setOpen] = useState(false);
  const menuId = useId();
  useEffect(() => setOpen(false), [path]);

  const links = (vertical: boolean) => (
    <ul className={cn('flex', vertical ? 'flex-col gap-1' : 'items-center gap-1')}>
      {nav.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={isActive(item.href, path) ? 'page' : undefined}
            className={cn('block', linkClass)}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <nav aria-label="Main" className="hidden items-center gap-3 md:flex">
        {links(false)}
        {cta ? (
          <Link href={cta.href} className={buttonClasses({ variant: ctaVariant, size: 'sm' })}>
            {cta.label}
          </Link>
        ) : null}
      </nav>
      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((value) => !value)}
          className="flex size-11 items-center justify-center rounded-control shadow-neu-raised-sm focus-visible:outline-2 focus-visible:outline-brand"
        >
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
        </button>
        <nav
          id={menuId}
          aria-label="Main"
          hidden={!open}
          className="absolute inset-x-0 top-full z-40 border-t border-shadow-dark bg-surface px-4 py-3 shadow-neu-raised"
        >
          {links(true)}
          {cta ? (
            <Link
              href={cta.href}
              className={buttonClasses({
                variant: ctaVariant,
                size: 'sm',
                className: 'mt-3 w-full',
              })}
            >
              {cta.label}
            </Link>
          ) : null}
        </nav>
      </div>
    </>
  );
}
