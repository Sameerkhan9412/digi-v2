'use client';

import { cn } from '@digimart/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { AppNotification } from '@/lib/account';
import { clientApi, unwrap } from '@/lib/client-api';
import { timeAgo } from '@/lib/format';
import { queryKeys, useUnreadMessages, useUnreadNotifications } from '@/lib/queries';

const roundButton =
  'relative size-11 items-center justify-center rounded-full bg-surface text-teal shadow-neu-raised-sm transition-shadow duration-200 hover:shadow-neu-raised active:shadow-neu-inset';

function CountBadge({ count }: { count: number | undefined }) {
  if (!count) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-strong px-1 text-[11px] font-semibold text-white"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

const countLabel = (noun: string, count: number | undefined) =>
  count ? `${noun}, ${count} unread` : noun;

/** Navbar Messages icon with the unread count (polled every minute). */
export function MessagesLink({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const unread = useUnreadMessages(signedIn);
  return (
    <Link
      href="/messages"
      aria-label={countLabel('Messages', unread.data)}
      className={cn(roundButton, className ?? 'inline-flex')}
    >
      <MessageSquare aria-hidden="true" className="size-5" />
      <CountBadge count={unread.data} />
    </Link>
  );
}

/** Bell with the unread count; opens the latest notifications. */
export function NotificationBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const client = useQueryClient();
  const unread = useUnreadNotifications(true);
  const latest = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () =>
      unwrap(clientApi.GET('/api/v1/notifications', { params: { query: { limit: 8 } } })),
    enabled: open,
  });

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.unreadNotifications }),
      client.invalidateQueries({ queryKey: queryKeys.notifications }),
    ]);
  const markRead = useMutation({
    mutationFn: (id: string) =>
      unwrap(clientApi.POST('/api/v1/notifications/{id}/read', { params: { path: { id } } })),
    onSettled: refresh,
  });
  const markAll = useMutation({
    mutationFn: () => unwrap(clientApi.POST('/api/v1/notifications/read-all')),
    onSettled: refresh,
  });

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        root.current?.querySelector<HTMLButtonElement>('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function openNotification(item: AppNotification) {
    if (!item.readAt) markRead.mutate(item.id);
    setOpen(false);
    if (item.link?.startsWith('/')) router.push(item.link);
  }

  return (
    <div ref={root} className={cn('relative', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={countLabel('Notifications', unread.data)}
        onClick={() => setOpen((value) => !value)}
        className={cn(roundButton, 'inline-flex')}
      >
        <Bell aria-hidden="true" className="size-5" />
        <CountBadge count={unread.data} />
      </button>
      {open ? (
        <div
          id={panelId}
          role="region"
          aria-label="Latest notifications"
          className="absolute right-0 top-full z-50 mt-3 w-[min(22rem,calc(100vw-2rem))] rounded-card bg-surface shadow-neu-raised"
        >
          <div className="flex items-center justify-between gap-3 border-b border-shadow-dark px-4 py-3">
            <h2 className="font-semibold">Notifications</h2>
            {unread.data ? (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="inline-flex items-center gap-1 text-sm font-medium text-brand-strong hover:underline disabled:opacity-60"
              >
                <CheckCheck aria-hidden="true" className="size-4" />
                Mark all read
              </button>
            ) : null}
          </div>
          <div aria-busy={latest.isPending} className="max-h-[60dvh] overflow-y-auto">
            {latest.isPending ? (
              <p className="px-4 py-6 text-center text-sm text-muted">Loading…</p>
            ) : latest.isError ? (
              <p className="px-4 py-6 text-center text-sm text-danger-strong">
                Notifications could not be loaded.
              </p>
            ) : latest.data.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted">
                You are all caught up. New enquiries, quotes and replies show up here.
              </p>
            ) : (
              <ul>
                {latest.data.map((item) => (
                  <li key={item.id} className="border-b border-shadow-dark last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openNotification(item)}
                      className="flex w-full gap-3 px-4 py-3 text-left hover:bg-shadow-dark/15"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-1.5 size-2 shrink-0 rounded-full',
                          item.readAt ? 'bg-transparent' : 'bg-accent-strong',
                        )}
                      />
                      <span className="min-w-0">
                        <span className={cn('block text-sm', !item.readAt && 'font-semibold')}>
                          {!item.readAt ? <span className="sr-only">Unread: </span> : null}
                          {item.title}
                        </span>
                        {item.body ? (
                          <span className="line-clamp-2 text-sm text-muted">{item.body}</span>
                        ) : null}
                        <time dateTime={item.createdAt} className="text-xs text-teal">
                          {timeAgo(item.createdAt)}
                        </time>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link
            href="/account/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-shadow-dark px-4 py-3 text-center text-sm font-semibold text-brand-strong hover:underline"
          >
            All notifications and settings
          </Link>
        </div>
      ) : null}
    </div>
  );
}
