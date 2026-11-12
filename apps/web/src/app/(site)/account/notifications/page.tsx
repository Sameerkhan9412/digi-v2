import { EmptyState } from '@digimart/ui';
import { Bell } from 'lucide-react';
import type { Metadata } from 'next';
import { PageLinks } from '@/components/catalog/page-links';
import { getNotificationPreferences, getNotifications } from '@/lib/account';
import { timeAgo } from '@/lib/format';
import { MarkAllReadButton, NotificationRow, NotificationSettings } from './notification-settings';

export const metadata: Metadata = {
  title: 'Notifications',
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ page?: string }> };

/** Every notification, plus per-type email / in-app settings. */
export default async function NotificationsPage({ searchParams }: Props) {
  const page = Math.min(100, Math.max(1, Number((await searchParams).page) || 1));
  const [list, preferences] = await Promise.all([
    getNotifications(page, 20),
    getNotificationPreferences(),
  ]);
  const hasUnread = list.data.some((item) => !item.readAt);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:px-6">
      <section aria-labelledby="notifications-heading" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h1 id="notifications-heading" className="text-2xl font-semibold">
            Notifications
          </h1>
          {hasUnread ? <MarkAllReadButton /> : null}
        </div>
        {list.data.length === 0 ? (
          <EmptyState
            icon={<Bell />}
            title="No notifications yet"
            description="Enquiries, quotations and replies will show up here."
          />
        ) : (
          <ul className="overflow-hidden rounded-card bg-surface shadow-neu-raised-sm">
            {list.data.map((item) => (
              <li key={item.id} className="relative border-b border-shadow-dark last:border-b-0">
                <NotificationRow item={item} />
                <time
                  dateTime={item.createdAt}
                  className="pointer-events-none absolute right-4 top-4 text-xs text-muted"
                >
                  {timeAgo(item.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
        <PageLinks
          page={list.meta.page}
          pageCount={list.meta.pageCount}
          hrefFor={(p) => (p > 1 ? `/account/notifications?page=${p}` : '/account/notifications')}
        />
      </section>
      <section
        aria-labelledby="settings-heading"
        className="self-start rounded-card bg-surface p-5 shadow-neu-raised lg:sticky lg:top-40"
      >
        <h2 id="settings-heading" className="text-lg font-semibold">
          What should we tell you?
        </h2>
        <NotificationSettings initial={preferences} />
      </section>
    </div>
  );
}
