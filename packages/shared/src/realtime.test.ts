import { describe, expect, it } from 'vitest';
import {
  addMessage,
  REALTIME,
  handshakeAuthSchema,
  markMineRead,
  readInSchema,
  typingInSchema,
  userRoom,
} from './realtime';
import { type Message } from './schemas/leads';

const message = (id: string, over: Partial<Message> = {}): Message => ({
  id,
  kind: 'TEXT',
  body: id,
  attachments: [],
  quotationId: null,
  mine: false,
  senderName: 'Acme',
  readAt: null,
  createdAt: '2026-11-16T10:00:00.000Z',
  ...over,
});

describe('handshake auth', () => {
  const ticket = 'a'.repeat(32);
  it('accepts a ticket or a token, not both and not neither', () => {
    expect(handshakeAuthSchema.safeParse({ ticket }).success).toBe(true);
    expect(handshakeAuthSchema.safeParse({ token: 'jwt' }).success).toBe(true);
    expect(handshakeAuthSchema.safeParse({ ticket, token: 'jwt' }).success).toBe(false);
    expect(handshakeAuthSchema.safeParse({}).success).toBe(false);
  });
});

describe('client events', () => {
  it('validates typing and read payloads', () => {
    expect(typingInSchema.safeParse({ threadId: 't1', typing: true }).success).toBe(true);
    expect(typingInSchema.safeParse({ threadId: 't1' }).success).toBe(false);
    expect(readInSchema.safeParse({ threadId: '' }).success).toBe(false);
    expect(readInSchema.safeParse({ threadId: 'x'.repeat(65) }).success).toBe(false);
  });
});

describe('cache helpers', () => {
  it('puts a pushed message first', () => {
    expect(addMessage([message('a')], message('b')).map((m) => m.id)).toEqual(['b', 'a']);
  });

  it('does not duplicate a message the sender already has', () => {
    const current = [message('a', { mine: true })];
    expect(addMessage(current, message('a', { mine: true }))).toHaveLength(1);
  });

  it('marks only my unread messages read', () => {
    const result = markMineRead(
      [
        message('a', { mine: true }),
        message('b', { mine: true, readAt: '2026-11-16T09:00:00.000Z' }),
        message('c'),
      ],
      '2026-11-16T11:00:00.000Z',
    );
    expect(result.map((m) => m.readAt)).toEqual([
      '2026-11-16T11:00:00.000Z',
      '2026-11-16T09:00:00.000Z',
      null,
    ]);
  });

  it('names the per-user room', () => {
    expect(userRoom('u1')).toBe('user:u1');
  });
});

describe('socket path', () => {
  it('stays out of the REST ticket route', () => {
    // Engine.io answers every URL under `<path>/` itself ("Transport unknown"), so a REST route
    // below the socket path can never be reached.
    const ticketRoute = '/api/v1/realtime/ticket';
    expect(ticketRoute.startsWith(`${REALTIME.PATH}/`)).toBe(false);
    expect(ticketRoute).not.toBe(REALTIME.PATH);
  });
});
