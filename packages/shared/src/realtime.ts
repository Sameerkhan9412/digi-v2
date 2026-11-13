import { z } from 'zod';
import { type Message, messageSchema } from './schemas/leads';

/**
 * Live chat protocol (ADR-0021), shared by the API gateway, the web app and, later, the
 * Android app. Sockets only push: sending a message is still `POST /threads/{id}/messages`, so
 * every client works without a socket and the REST API stays the single source of truth.
 */
export const REALTIME = {
  /** Socket.io path on the API origin. */
  PATH: '/api/v1/realtime',
  /** A ticket is single use and expires quickly; clients fetch a fresh one per (re)connect. */
  TICKET_TTL_SECONDS: 60,
  /** Typing indicators are dropped by the receiver after this long without a refresh. */
  TYPING_TIMEOUT_MS: 4_000,
  /** The sender repeats "typing" at most this often while the draft changes. */
  TYPING_SEND_INTERVAL_MS: 2_500,
  /** Per-socket cap on client events per window; the excess is ignored. */
  MAX_EVENTS_PER_WINDOW: 30,
  EVENT_WINDOW_MS: 10_000,
} as const;

/** Event names. Server → client unless marked. */
export const REALTIME_EVENTS = {
  /** A message arrived in one of my threads (also my own, sent from another device). */
  MESSAGE: 'message:new',
  /** The other side is typing, or stopped. Also client → server. */
  TYPING: 'thread:typing',
  /** The other side read my messages. Also client → server: "I read this thread". */
  READ: 'thread:read',
} as const;

/** `POST /realtime/ticket`: what a signed-in client sends in the socket handshake `auth`. */
export const realtimeTicketSchema = z.object({
  ticket: z.string().min(16),
  expiresIn: z.int().positive(),
});
export type RealtimeTicket = z.output<typeof realtimeTicketSchema>;

/** Handshake `auth`: web sends a `ticket`; native apps may send their access `token`. */
export const handshakeAuthSchema = z
  .object({
    ticket: z.string().min(16).max(200).optional(),
    token: z.string().max(2000).optional(),
  })
  .refine((v) => Boolean(v.ticket) !== Boolean(v.token), 'Send either ticket or token');

/** Client → server. */
export const typingInSchema = z.object({
  threadId: z.string().min(1).max(64),
  typing: z.boolean(),
});
export type TypingIn = z.output<typeof typingInSchema>;
export const readInSchema = z.object({ threadId: z.string().min(1).max(64) });
export type ReadIn = z.output<typeof readInSchema>;

/** Server → client. */
export const messageEventSchema = z.object({ threadId: z.string(), message: messageSchema });
export type MessageEvent = { threadId: string; message: Message };
export const typingEventSchema = z.object({
  threadId: z.string(),
  typing: z.boolean(),
  name: z.string(),
});
export type TypingEvent = z.output<typeof typingEventSchema>;
export const readEventSchema = z.object({ threadId: z.string(), at: z.iso.datetime() });
export type ReadEvent = z.output<typeof readEventSchema>;

/** Room every socket of a user joins; the server emits to participants through it. */
export const userRoom = (userId: string): string => `user:${userId}`;

/* ───────────── client-side state helpers (pure, shared with Android's logic by spec) ───────────── */

/**
 * Adds a pushed message to a thread's cache. The cache is newest first, as the REST list is.
 * A message already present (the sender's own REST response arrived first) is not duplicated.
 */
export function addMessage(current: readonly Message[], incoming: Message): Message[] {
  if (current.some((m) => m.id === incoming.id)) return [...current];
  return [incoming, ...current];
}

/** The other side read the thread at `at`: my unread messages become read. */
export function markMineRead(current: readonly Message[], at: string): Message[] {
  return current.map((m) => (m.mine && !m.readAt ? { ...m, readAt: at } : m));
}
