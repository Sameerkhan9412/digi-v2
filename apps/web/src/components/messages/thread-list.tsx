'use client';

import { Avatar, cn } from '@digimart/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect } from 'react';
import type { Thread } from '@/lib/account';
import { clientApi, unwrap } from '@/lib/client-api';
import { timeAgo } from '@/lib/format';
import { queryKeys } from '@/lib/queries';

/** Conversation list; refreshes every 30 seconds so new replies surface without reloading. */
export function ThreadList({ initial, selectedId }: { initial: Thread[]; selectedId?: string }) {
  const client = useQueryClient();
  // Each server render brings a fresh snapshot; it wins over an older cached list.
  useEffect(() => {
    client.setQueryData(queryKeys.threads, initial);
  }, [client, initial]);
  const threads = useQuery({
    queryKey: queryKeys.threads,
    queryFn: () => unwrap(clientApi.GET('/api/v1/threads', { params: { query: { limit: 30 } } })),
    initialData: initial,
    refetchInterval: 30_000,
  });

  if (threads.data.length === 0) {
    return (
      <p className="p-6 text-center text-sm text-muted">
        No conversations yet. Enquiries you send and quotes you receive appear here.
      </p>
    );
  }
  return (
    <ul aria-label="Conversations" className="flex flex-col">
      {threads.data.map((thread) => {
        const active = thread.id === selectedId;
        const unread = thread.unreadCount > 0 && !active;
        return (
          <li key={thread.id} className="border-b border-shadow-dark last:border-b-0">
            <Link
              href={`/messages/${thread.id}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex gap-3 px-4 py-3 transition-colors',
                active ? 'bg-shadow-dark/30' : 'hover:bg-shadow-dark/15',
              )}
            >
              <Avatar name={thread.counterpart.name} src={thread.counterpart.image?.thumb} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn('truncate', unread ? 'font-semibold' : 'font-medium')}>
                    {thread.counterpart.name}
                  </span>
                  <time dateTime={thread.lastMessageAt} className="shrink-0 text-xs text-muted">
                    {timeAgo(thread.lastMessageAt)}
                  </time>
                </span>
                <span className="block truncate text-sm text-teal">{thread.subject}</span>
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'truncate text-sm',
                      unread ? 'font-medium text-navy' : 'text-muted',
                    )}
                  >
                    {thread.lastMessage ?? 'No messages yet'}
                  </span>
                  {unread ? (
                    <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent-strong px-1.5 text-xs font-semibold text-white">
                      {thread.unreadCount}
                      <span className="sr-only"> unread</span>
                    </span>
                  ) : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
