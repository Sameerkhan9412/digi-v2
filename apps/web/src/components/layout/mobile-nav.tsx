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
  UserPlus,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type Currency } from '@digimart/shared';
import type { CurrentUser } from '@/lib/auth/session';
import { accountLinks } from './account-menu';
import { NavbarSearch } from './navbar-search';
import { Preferences } from './preferences';
import { useSignOut } from './use-sign-out';

const linkClass =
  'flex items-center gap-3 rounded-control px-3 py-3 text-[15px] text-navy hover:bg-shadow-dark/40 [&>svg]:size-5 [&>svg]:text-teal';

/** Hamburger drawer (below lg) holding the navbar buttons and account links. */
export function MobileNav({
  user,
  loginHref,
  currency,
}: {
  user: CurrentUser | null;
  loginHref: string;
  currency: Currency;
}) {
  const t = useTranslations('Nav');
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const signOut = useSignOut();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <IconButton
        label={t('openMenu')}
        icon={<Menu />}
        onClick={() => setOpen(true)}
        className="lg:hidden"
        aria-haspopup="dialog"
      />
      <Drawer open={open} onClose={() => setOpen(false)} title={t('menu')} side="left">
        <nav aria-label={t('main')} className="flex flex-col gap-1">
          {!user ? (
            <div className="mb-3 grid grid-cols-2 gap-2">
              <Link
                href={loginHref}
                className={buttonClasses({ variant: 'neutral', fullWidth: true })}
              >
                <LogIn aria-hidden="true" className="size-4" />
                {t('signIn')}
              </Link>
              <Link
                href="/signup"
                className={buttonClasses({ variant: 'primary', fullWidth: true })}
              >
                <UserPlus aria-hidden="true" className="size-4" />
                {t('signUp')}
              </Link>
            </div>
          ) : null}
          <Link href="/categories" className={linkClass}>
            <LayoutGrid aria-hidden="true" />
            {t('allCategories')}
          </Link>
          <Link href="/exporters" className={linkClass}>
            <Globe2 aria-hidden="true" />
            {t('exporters')}
          </Link>
          <Link href="/sell" className={linkClass}>
            <Store aria-hidden="true" />
            {t('sellOn')}
          </Link>
          <Link href="/messages" className={linkClass}>
            <MessageSquare aria-hidden="true" />
            {t('messages')}
          </Link>
          <Link href="/help" className={linkClass}>
            <HelpCircle aria-hidden="true" />
            {t('help')}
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
                  {t(link.label)}
                </Link>
              ))}
              <button
                type="button"
                onClick={() => void signOut()}
                className={`${linkClass} text-left text-danger-strong [&>svg]:text-danger-strong`}
              >
                <LogOut aria-hidden="true" />
                {t('signOut')}
              </button>
            </>
          ) : null}
          <div role="separator" className="my-2 h-px bg-shadow-dark" />
          <Preferences currency={currency} className="px-3 py-2 text-sm" />
        </nav>
      </Drawer>
    </>
  );
}

/** Search icon (below md) that opens a full-width search sheet. */
export function MobileSearch({ apiUrl }: { apiUrl?: string }) {
  const t = useTranslations('Nav');
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        label={t('search')}
        icon={<Search />}
        onClick={() => setOpen(true)}
        className="md:hidden"
        aria-haspopup="dialog"
      />
      <Drawer open={open} onClose={() => setOpen(false)} title={t('search')} side="bottom">
        <NavbarSearch showCity={false} autoFocus apiUrl={apiUrl} />
      </Drawer>
    </>
  );
}
