'use client';

import { cn } from '@digimart/ui';
import { Home, LayoutGrid, MessageSquare, PlusCircle, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUnreadMessages } from '@/lib/queries';

/** Sticky bottom navigation on phones (hidden from md up). */
export function MobileBottomBar({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('Nav');
  const pathname = usePathname();
  const unread = useUnreadMessages(signedIn).data ?? 0;
  const items = [
    { href: '/', label: t('home'), icon: Home, match: (p: string) => p === '/' },
    {
      href: '/categories',
      label: t('categories'),
      icon: LayoutGrid,
      match: (p: string) => p.startsWith('/categor'),
    },
    {
      href: '/post-requirement',
      label: t('postRequirement'),
      icon: PlusCircle,
      match: (p: string) => p.startsWith('/post-requirement'),
      primary: true,
    },
    {
      href: '/messages',
      label: t('messages'),
      icon: MessageSquare,
      match: (p: string) => p.startsWith('/messages'),
    },
    {
      href: signedIn ? '/buyer' : '/login',
      label: t('account'),
      icon: UserRound,
      match: (p: string) =>
        p.startsWith('/buyer') || p.startsWith('/login') || p.startsWith('/account'),
    },
  ];

  return (
    <nav
      aria-label={t('quickLinks')}
      className="fixed inset-x-0 bottom-0 z-40 bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_16px_var(--shadow-dark)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {items.map(({ href, label, icon: Icon, match, primary }) => {
          const active = match(pathname);
          return (
            <li key={label}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium leading-tight',
                  active ? 'text-brand-strong' : 'text-teal',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'relative flex items-center justify-center rounded-full',
                    primary
                      ? '-mt-5 size-12 bg-accent-strong text-white shadow-neu-raised'
                      : 'size-7',
                    active && !primary && 'shadow-neu-inset',
                  )}
                >
                  <Icon className={primary ? 'size-6' : 'size-5'} />
                  {href === '/messages' && unread > 0 ? (
                    <span className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-strong px-1 text-[10px] font-semibold text-white">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </span>
                <span className="text-center">
                  {label}
                  {href === '/messages' && unread > 0 ? (
                    <span className="sr-only">, {t('unread', { count: unread })}</span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
