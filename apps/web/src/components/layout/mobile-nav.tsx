'use client';

import { buttonClasses, Drawer, IconButton } from '@digimart/ui';
import {
  Globe2,
  HelpCircle,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  Store,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { CurrentUser } from '@/lib/auth/session';
import { accountLinks } from './account-menu';
import { NavbarSearch } from './navbar-search';
import { useSignOut } from './use-sign-out';

const linkClass =
  'flex items-center gap-3 rounded-control px-3 py-3 text-[15px] text-navy hover:bg-shadow-dark/40 [&>svg]:size-5 [&>svg]:text-teal';

/** Hamburger drawer (below lg) holding the navbar buttons and account links. */
export function MobileNav({ user, loginHref }: { user: CurrentUser | null; loginHref: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const signOut = useSignOut();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <IconButton
        label="Open menu"
        icon={<Menu />}
        onClick={() => setOpen(true)}
        className="lg:hidden"
        aria-haspopup="dialog"
      />
      <Drawer open={open} onClose={() => setOpen(false)} title="Menu" side="left">
        <nav aria-label="Main" className="flex flex-col gap-1">
          {!user ? (
            <Link
              href={loginHref}
              className={buttonClasses({ variant: 'primary', fullWidth: true, className: 'mb-3' })}
            >
              <LogIn aria-hidden="true" className="size-4" />
              Sign In / Sign Up
            </Link>
          ) : null}
          <Link href="/categories" className={linkClass}>
            <LayoutGrid aria-hidden="true" />
            All Categories
          </Link>
          <Link href="/exporters" className={linkClass}>
            <Globe2 aria-hidden="true" />
            Exporters
          </Link>
          <Link href="/sell" className={linkClass}>
            <Store aria-hidden="true" />
            Sell on Digimart 360
          </Link>
          <Link href="/messages" className={linkClass}>
            <MessageSquare aria-hidden="true" />
            Messages
          </Link>
          <Link href="/help" className={linkClass}>
            <HelpCircle aria-hidden="true" />
            Help
          </Link>
          {user ? (
            <>
              <div role="separator" className="my-2 h-px bg-shadow-dark" />
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                {user.name ?? user.email}
              </p>
              {accountLinks(user).map((link) => (
                <Link key={link.href} href={link.href} className={linkClass}>
                  {link.icon}
                  {link.label}
                </Link>
              ))}
              <button
                type="button"
                onClick={() => void signOut()}
                className={`${linkClass} text-left text-danger-strong [&>svg]:text-danger-strong`}
              >
                <LogOut aria-hidden="true" />
                Sign Out
              </button>
            </>
          ) : null}
        </nav>
      </Drawer>
    </>
  );
}

/** Search icon (below md) that opens a full-width search sheet. */
export function MobileSearch({ apiUrl }: { apiUrl?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        label="Search"
        icon={<Search />}
        onClick={() => setOpen(true)}
        className="md:hidden"
        aria-haspopup="dialog"
      />
      <Drawer open={open} onClose={() => setOpen(false)} title="Search" side="bottom">
        <NavbarSearch showCity={false} autoFocus apiUrl={apiUrl} />
      </Drawer>
    </>
  );
}
