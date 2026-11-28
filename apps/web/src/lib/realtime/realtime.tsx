'use client';

import { REALTIME, REALTIME_EVENTS } from '@digimart/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { clientApi, unwrap } from '@/lib/client-api';
import { queryKeys } from '@/lib/queries';

type Handler = (payload: unknown) => void;

interface RealtimeContextValue {
  /** True while the socket is open. Callers poll less often then. */
  connected: boolean;
  emit: (event: string, payload: unknown) => void;
  /** Subscribes to a server event; returns the unsubscribe function. */
  on: (event: string, handler: Handler) => () => void;
}

const idle: RealtimeContextValue = {
  connected: false,
  emit: () => undefined,
  on: () => () => undefined,
};
const RealtimeContext = createContext<RealtimeContextValue>(idle);

/**
 * Opens the live-updates socket for a signed-in visitor (ADR-0026). The access token stays in
 * its httpOnly cookie: the browser asks the API, through the BFF, for a one-time ticket and
 * hands that to the socket. Every reconnect fetches a fresh ticket.
 *
 * Live updates are an enhancement. If the socket cannot connect, pages keep working by polling.
 */
export function RealtimeProvider({
  signedIn,
  apiUrl,
  children,
}: {
  signedIn: boolean;
  apiUrl: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const handlers = useRef(new Map<string, Set<Handler>>());
  const socketRef = useRef<{ emit: (event: string, payload: unknown) => void } | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let closed = false;
    let close: (() => void) | undefined;

    void import('socket.io-client').then(({ io }) => {
      if (closed) return;
      const socket = io(apiUrl, {
        path: REALTIME.PATH,
        transports: ['websocket'],
        reconnectionDelayMax: 30_000,
        auth: (done) => {
          unwrap(clientApi.POST('/api/v1/realtime/ticket'))
            .then((issued) => done({ ticket: issued.ticket }))
            .catch(() => done({}));
        },
      });
      socketRef.current = socket;
      socket.on('connect', () => setConnected(true));
      socket.on('disconnect', () => setConnected(false));
      socket.onAny((event: string, payload: unknown) => {
        handlers.current.get(event)?.forEach((handler) => handler(payload));
      });
      // Navbar badge and conversation list follow every new message.
      socket.on(REALTIME_EVENTS.MESSAGE, () => {
        void client.invalidateQueries({ queryKey: queryKeys.unreadMessages });
        void client.invalidateQueries({ queryKey: queryKeys.threads, exact: true });
      });
      close = () => {
        socket.off();
        socket.close();
      };
    });

    return () => {
      closed = true;
      close?.();
      socketRef.current = null;
      setConnected(false);
    };
  }, [signedIn, apiUrl, client]);

  const emit = useCallback((event: string, payload: unknown) => {
    socketRef.current?.emit(event, payload);
  }, []);
  const on = useCallback((event: string, handler: Handler) => {
    const set = handlers.current.get(event) ?? new Set<Handler>();
    set.add(handler);
    handlers.current.set(event, set);
    return () => {
      set.delete(handler);
    };
  }, []);

  const value = useMemo(() => ({ connected, emit, on }), [connected, emit, on]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = (): RealtimeContextValue => useContext(RealtimeContext);

/** Runs `handler` for every `event` while the component is mounted. */
export function useRealtimeEvent<T>(event: string, handler: (payload: T) => void): void {
  const { on } = useRealtime();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => on(event, (payload) => latest.current(payload as T)), [on, event]);
}
