'use client';

import { Avatar, DropdownMenu, type MenuItem } from '@digimart/ui';
import {
  ChevronDown,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  PhoneCall,
  ShieldCheck,
  Store,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { CurrentUser } from '@/lib/auth/session';
import { useSignOut } from './use-sign-out';

export function accountLinks(
  user: CurrentUser,
): { label: string; href: string; icon: React.ReactNode }[] {
  return [
    { label: 'myDashboard', href: '/buyer', icon: <LayoutDashboard /> },
    user.company
      ? { label: 'sellerDashboard', href: '/seller', icon: <Store /> }
      : { label: 'startSelling', href: '/seller/onboarding', icon: <Store /> },
    { label: 'myRequirements', href: '/buyer/requirements', icon: <ClipboardList /> },
    { label: 'profile', href: '/account/complete-profile', icon: <UserRound /> },
    { label: 'security', href: '/account/security', icon: <KeyRound /> },
    ...(user.role === 'ADMIN'
      ? [{ label: 'adminPanel', href: '/admin', icon: <ShieldCheck /> }]
      : []),
    // Telecallers, managers and viewers get the CRM one tap away (admins have it in the admin menu).
    // Telecallers get their own calling panel; managers and viewers the CRM in the admin area.
    ...(user.crmRole === 'TELECALLER'
      ? [{ label: 'telecallingPanel', href: '/telecaller', icon: <PhoneCall /> }]
      : user.crmRole
        ? [{ label: 'smartTelecrm', href: '/admin/telecrm', icon: <PhoneCall /> }]
        : []),
  ];
}

export function AccountMenu({ user }: { user: CurrentUser }) {
  const t = useTranslations('Nav');
  const signOut = useSignOut();
  const items: MenuItem[] = [
    ...accountLinks(user).map((link) => ({ ...link, label: t(link.label) })),
    'separator',
    { label: t('signOut'), icon: <LogOut />, onSelect: () => void signOut() },
  ];
  const displayName = user.name ?? user.email;

  return (
    <DropdownMenu
      triggerLabel={t('accountMenuFor', { name: displayName })}
      triggerClassName="inline-flex items-center gap-2 rounded-full bg-surface py-1 pl-1 pr-3 shadow-neu-raised-sm transition-shadow duration-200 hover:shadow-neu-raised"
      trigger={
        <>
          <Avatar name={user.name ?? user.email} src={user.image} size="sm" />
          <span className="hidden max-w-28 truncate text-sm font-medium text-navy xl:inline">
            {user.name?.split(' ')[0] ?? t('account')}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 text-teal" />
        </>
      }
      header={
        <div className="flex flex-col">
          <span className="font-medium text-navy">{displayName}</span>
          {user.name ? <span className="text-xs text-muted">{user.email}</span> : null}
        </div>
      }
      items={items}
      linkComponent={Link}
    />
  );
}
