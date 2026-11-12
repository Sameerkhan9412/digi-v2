'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clientApi, unwrap } from './client-api';

/** TanStack Query keys shared by every client component (ADR-0011). */
export const queryKeys = {
  unreadMessages: ['threads', 'unread-count'] as const,
  threads: ['threads'] as const,
  thread: (id: string) => ['threads', id] as const,
  messages: (id: string) => ['threads', id, 'messages'] as const,
  unreadNotifications: ['notifications', 'unread-count'] as const,
  notifications: ['notifications', 'latest'] as const,
  savedIds: ['saved', 'ids'] as const,
};

const MINUTE = 60_000;

/** Unread messages for the navbar badge; polls every minute while the tab is visible. */
export function useUnreadMessages(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.unreadMessages,
    queryFn: () => unwrap(clientApi.GET('/api/v1/threads/unread-count')),
    enabled,
    refetchInterval: MINUTE,
    select: (data) => data.unread,
  });
}

export function useUnreadNotifications(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.unreadNotifications,
    queryFn: () => unwrap(clientApi.GET('/api/v1/notifications/unread-count')),
    enabled,
    refetchInterval: MINUTE,
    select: (data) => data.unread,
  });
}

export type SavedKind = 'products' | 'companies';

/** Every saved id (one small request), so any page can show filled hearts. */
export function useSavedIds(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.savedIds,
    queryFn: () => unwrap(clientApi.GET('/api/v1/users/me/saved/ids')),
    enabled,
    staleTime: 5 * MINUTE,
  });
}

/** Save or unsave with an optimistic heart; rolls back on failure. */
export function useToggleSaved() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ type, id, saved }: { type: SavedKind; id: string; saved: boolean }) => {
      const params = { params: { path: { type, id } } };
      if (saved) await unwrap(clientApi.PUT('/api/v1/users/me/saved/{type}/{id}', params));
      else await unwrap(clientApi.DELETE('/api/v1/users/me/saved/{type}/{id}', params));
    },
    onMutate: async ({ type, id, saved }) => {
      await client.cancelQueries({ queryKey: queryKeys.savedIds });
      const previous = client.getQueryData<{ productIds: string[]; companyIds: string[] }>(
        queryKeys.savedIds,
      );
      if (previous) {
        const key = type === 'products' ? 'productIds' : 'companyIds';
        const ids = previous[key].filter((existing) => existing !== id);
        client.setQueryData(queryKeys.savedIds, {
          ...previous,
          [key]: saved ? [...ids, id] : ids,
        });
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) client.setQueryData(queryKeys.savedIds, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.savedIds }),
  });
}
