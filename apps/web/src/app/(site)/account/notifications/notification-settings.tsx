'use client';

import { Button, Switch, useToast } from '@digimart/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AppNotification, NotificationPreference } from '@/lib/account';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { queryKeys } from '@/lib/queries';

const LABELS: Record<NotificationPreference['type'], { title: string; description: string }> = {
  ENQUIRY_NEW: { title: 'New enquiries', description: 'A buyer contacts your company.' },
  QUOTATION_NEW: { title: 'New quotations', description: 'A supplier quotes on your request.' },
  QUOTATION_UPDATED: {
    title: 'Quotation decisions',
    description: 'A buyer accepts or declines your quote.',
  },
  MESSAGE_NEW: { title: 'New messages', description: 'Replies in your conversations.' },
  BUY_LEAD_MATCH: {
    title: 'Matching buy leads',
    description:
      'New requirements in the categories you sell: instantly on paid plans, as a daily digest on Free.',
  },
};

/** Email and in-app switches per notification type. Account and security emails always go out. */
export function NotificationSettings({ initial }: { initial: NotificationPreference[] }) {
  const toast = useToast();
  const [prefs, setPrefs] = useState(initial);
  const dirty = JSON.stringify(prefs) !== JSON.stringify(initial);
  const save = useMutation({
    mutationFn: () =>
      unwrap(clientApi.PUT('/api/v1/notifications/preferences', { body: { preferences: prefs } })),
    onSuccess: (saved) => {
      setPrefs(saved);
      toast.show({ title: 'Notification settings saved', variant: 'success' });
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });
  const update = (type: string, channel: 'email' | 'inApp', value: boolean) =>
    setPrefs((current) => current.map((p) => (p.type === type ? { ...p, [channel]: value } : p)));

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-shadow-dark">
        {prefs.map((pref) => (
          <li
            key={pref.type}
            className="grid gap-3 py-4 sm:grid-cols-[1fr_auto_auto] sm:items-center"
          >
            <div>
              <p className="font-medium">{LABELS[pref.type].title}</p>
              <p className="text-sm text-muted">{LABELS[pref.type].description}</p>
            </div>
            <Switch
              label="Email"
              checked={pref.email}
              onChange={(value) => update(pref.type, 'email', value)}
            />
            <Switch
              label="In app"
              checked={pref.inApp}
              onChange={(value) => update(pref.type, 'inApp', value)}
            />
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        Sign-in codes and account messages are always sent. WhatsApp alerts are not available yet.
      </p>
      <Button
        variant="primary"
        className="self-start"
        disabled={!dirty}
        loading={save.isPending}
        loadingLabel="Saving settings"
        onClick={() => save.mutate()}
      >
        Save settings
      </Button>
    </div>
  );
}

/** Notification row: opening it marks it read and follows its link. */
export function NotificationRow({ item }: { item: AppNotification }) {
  const router = useRouter();
  const client = useQueryClient();
  const read = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.POST('/api/v1/notifications/{id}/read', { params: { path: { id: item.id } } }),
      ),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.unreadNotifications }),
  });
  const open = () => {
    if (!item.readAt) read.mutate();
    if (item.link?.startsWith('/')) router.push(item.link);
    else router.refresh();
  };
  return (
    <button
      type="button"
      onClick={open}
      className="flex w-full gap-3 px-4 py-4 text-left hover:bg-shadow-dark/15"
    >
      <span
        aria-hidden="true"
        className={`mt-1.5 size-2 shrink-0 rounded-full ${item.readAt ? 'bg-transparent' : 'bg-accent-strong'}`}
      />
      <span className="min-w-0 flex-1">
        <span className={`block ${item.readAt ? '' : 'font-semibold'}`}>
          {item.readAt ? null : <span className="sr-only">Unread: </span>}
          {item.title}
        </span>
        {item.body ? <span className="block text-sm text-muted">{item.body}</span> : null}
      </span>
    </button>
  );
}

export function MarkAllReadButton() {
  const router = useRouter();
  const client = useQueryClient();
  const markAll = useMutation({
    mutationFn: () => unwrap(clientApi.POST('/api/v1/notifications/read-all')),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.unreadNotifications });
      router.refresh();
    },
  });
  return (
    <Button size="sm" loading={markAll.isPending} onClick={() => markAll.mutate()}>
      Mark all read
    </Button>
  );
}
