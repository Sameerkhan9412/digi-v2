import { buttonClasses } from '@digimart/ui';
import { Globe2, HelpCircle, Store } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { getCategoryTree } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth/session';
import { getDisplayCurrency } from '@/lib/currency';
import { getServerEnv } from '@/lib/env';
import { AccountMenu } from './account-menu';
import { CategoryBar } from './category-bar';
import { MessagesLink, NotificationBell } from './header-badges';
import { Logo } from './logo';
import { MobileNav, MobileSearch } from './mobile-nav';
import { NavbarSearch } from './navbar-search';
import { StickyHeader } from './sticky-header';
import { TopStrip } from './top-strip';

const navButton =
  'inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-teal transition-colors hover:bg-shadow-dark/40 hover:text-navy';

/**
 * Global header (server component): top strip, sticky neumorphic navbar, category bar.
 * Desktop (lg+): every button inline. Tablet (md): search bar + hamburger. Phone: logo,
 * search icon and hamburger.
 */
export async function SiteHeader() {
  const [user, categories, currency, t] = await Promise.all([
    getCurrentUser(),
    getCategoryTree(),
    getDisplayCurrency(),
    getTranslations('Nav'),
  ]);
  const loginHref = '/login';
  const apiUrl = getServerEnv().NEXT_PUBLIC_API_URL;

  return (
    <header className="contents">
      <TopStrip currency={currency} />
      <StickyHeader>
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 lg:gap-4 lg:px-6">
          <Logo priority />

          <NavbarSearch className="hidden min-w-0 flex-1 md:block" apiUrl={apiUrl} />
          <div className="flex-1 md:hidden" />

          <nav aria-label={t('primary')} className="hidden items-center gap-1 lg:flex">
            <Link href="/exporters" className={navButton}>
              <Globe2 aria-hidden="true" className="size-4" />
              {t('exporters')}
            </Link>
            <Link
              href="/sell"
              className={buttonClasses({
                variant: 'accent-outline',
                size: 'sm',
                className: 'mx-1',
              })}
            >
              <Store aria-hidden="true" className="size-4" />
              {t('sell')}
            </Link>
            <Link href="/help" className={navButton}>
              <HelpCircle aria-hidden="true" className="size-4" />
              {t('help')}
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <MobileSearch apiUrl={apiUrl} />
            <MessagesLink signedIn={Boolean(user)} className="hidden sm:inline-flex" />
            {user ? <NotificationBell /> : null}
            {user ? (
              <div className="hidden lg:block">
                <AccountMenu user={user} />
              </div>
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                <Link
                  href={loginHref}
                  className={buttonClasses({ variant: 'neutral', size: 'sm' })}
                >
                  {t('signIn')}
                </Link>
                <Link href="/signup" className={buttonClasses({ variant: 'primary', size: 'sm' })}>
                  {t('signUp')}
                </Link>
              </div>
            )}
            <MobileNav user={user} loginHref={loginHref} currency={currency} />
          </div>
        </div>
        <CategoryBar categories={categories} />
      </StickyHeader>
    </header>
  );
}
