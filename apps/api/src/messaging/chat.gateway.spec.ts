import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { REALTIME, REALTIME_EVENTS } from '@digimart/shared';
import { io, type Socket } from 'socket.io-client';
import { AccessRevocationService } from '../auth/access-revocation.service';
import { type AuthUser } from '../auth/auth.types';
import { TokenService } from '../auth/token.service';
import { RealtimeService } from '../realtime/realtime.service';
import { TicketService } from '../realtime/ticket.service';
import { ChatGateway } from './chat.gateway';
import { MessagingService } from './messaging.service';

const buyer: AuthUser = { id: 'buyer1', role: 'BUYER', companyId: null };
const seller: AuthUser = { id: 'owner1', role: 'SELLER', companyId: 'co1' };
const outsider: AuthUser = { id: 'other1', role: 'BUYER', companyId: null };

/** In-process Socket.io server with the real gateway and stubbed collaborators. */
async function start() {
  const tickets = new Map<string, AuthUser>();
  const blocked = new Set<string>();
  const markRead = jest.fn((_threadId: string, _user: AuthUser) => Promise.resolve(1));

  const moduleRef = await Test.createTestingModule({
    providers: [
      ChatGateway,
      RealtimeService,
      {
        provide: TicketService,
        useValue: {
          redeem: (ticket: string) => {
            const user = tickets.get(ticket) ?? null;
            tickets.delete(ticket); // single use
            return Promise.resolve(user);
          },
        },
      },
      {
        provide: TokenService,
        useValue: {
          verifyAccessToken: (token: string): AuthUser => {
            if (token !== 'good-jwt') throw new Error('bad token');
            return buyer;
          },
        },
      },
      {
        provide: AccessRevocationService,
        useValue: { isBlocked: (id: string) => Promise.resolve(blocked.has(id)) },
      },
      {
        provide: MessagingService,
        useValue: {
          markRead,
          access: (threadId: string, user: AuthUser) =>
            threadId === 't1' && (user.id === buyer.id || user.id === seller.id)
              ? Promise.resolve({
                  role: user.id === buyer.id ? 'buyer' : 'seller',
                  thread: { name: 'Buyer Name', company: { name: 'Acme Ltd' } },
                })
              : Promise.reject(new Error('THREAD_NOT_FOUND')),
          counterpartId: (_thread: unknown, role: 'buyer' | 'seller') =>
            role === 'buyer' ? seller.id : buyer.id,
        },
      },
    ],
  }).compile();

  const app: INestApplication = moduleRef.createNestApplication();
  app.useWebSocketAdapter(new IoAdapter(app));
  await app.listen(0);
  const address = app.getHttpServer().address() as { port: number };
  const url = `http://127.0.0.1:${address.port}`;
  const sockets: Socket[] = [];

  const connect = (auth: Record<string, string>) => {
    const socket = io(url, {
      path: REALTIME.PATH,
      auth,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    return socket;
  };
  const ready = (socket: Socket) =>
    new Promise<Socket>((resolve, reject) => {
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
    });
  const as = (user: AuthUser) => {
    const ticket = `ticket-${user.id}-${tickets.size}-xxxxxxxxxxxx`;
    tickets.set(ticket, user);
    return ready(connect({ ticket }));
  };
  const next = <T>(socket: Socket, event: string, ms = 1000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${event}`)), ms);
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  const silent = (socket: Socket, event: string, ms = 300) =>
    new Promise<boolean>((resolve) => {
      const handler = () => resolve(false);
      socket.once(event, handler);
      setTimeout(() => {
        socket.off(event, handler);
        resolve(true);
      }, ms);
    });

  return {
    app,
    realtime: moduleRef.get(RealtimeService),
    markRead,
    blocked,
    tickets,
    connect,
    ready,
    as,
    next,
    silent,
    stop: async () => {
      sockets.forEach((s) => s.close());
      await app.close();
    },
  };
}

describe('ChatGateway', () => {
  let ctx: Awaited<ReturnType<typeof start>>;
  beforeEach(async () => {
    ctx = await start();
  });
  afterEach(async () => {
    await ctx.stop();
  });

  it('refuses a connection without credentials', async () => {
    await expect(ctx.ready(ctx.connect({}))).rejects.toThrow('UNAUTHORIZED');
  });

  it('refuses an unknown ticket and a ticket used twice', async () => {
    await expect(ctx.ready(ctx.connect({ ticket: 'x'.repeat(24) }))).rejects.toThrow(
      'UNAUTHORIZED',
    );
    const ticket = 'single-use-ticket-0000000000';
    ctx.tickets.set(ticket, buyer);
    await ctx.ready(ctx.connect({ ticket }));
    await expect(ctx.ready(ctx.connect({ ticket }))).rejects.toThrow('UNAUTHORIZED');
  });

  it('accepts an access token for native apps, and rejects a bad one', async () => {
    await ctx.ready(ctx.connect({ token: 'good-jwt' }));
    await expect(ctx.ready(ctx.connect({ token: 'forged' }))).rejects.toThrow('UNAUTHORIZED');
  });

  it('refuses a blocked user', async () => {
    ctx.blocked.add(buyer.id);
    const ticket = 'blocked-user-ticket-000000000';
    ctx.tickets.set(ticket, buyer);
    await expect(ctx.ready(ctx.connect({ ticket }))).rejects.toThrow('UNAUTHORIZED');
  });

  it('delivers an event to every open session of the user, and to nobody else', async () => {
    const phone = await ctx.as(buyer);
    const laptop = await ctx.as(buyer);
    const stranger = await ctx.as(outsider);
    const payload = { threadId: 't1', message: { id: 'm1' } };

    const got = Promise.all([
      ctx.next(phone, REALTIME_EVENTS.MESSAGE),
      ctx.next(laptop, REALTIME_EVENTS.MESSAGE),
    ]);
    const strangerSilent = ctx.silent(stranger, REALTIME_EVENTS.MESSAGE);
    ctx.realtime.emitToUser(buyer.id, REALTIME_EVENTS.MESSAGE, payload);

    expect(await got).toEqual([payload, payload]);
    expect(await strangerSilent).toBe(true);
  });

  it('relays typing to the other side with the sender name', async () => {
    const fromBuyer = await ctx.as(buyer);
    const atSeller = await ctx.as(seller);
    const received = ctx.next<{ threadId: string; typing: boolean; name: string }>(
      atSeller,
      REALTIME_EVENTS.TYPING,
    );
    fromBuyer.emit(REALTIME_EVENTS.TYPING, { threadId: 't1', typing: true });
    expect(await received).toEqual({ threadId: 't1', typing: true, name: 'Buyer Name' });
  });

  it('ignores typing for a thread the user is not part of', async () => {
    const atSeller = await ctx.as(seller);
    const intruder = await ctx.as(outsider);
    const silent = ctx.silent(atSeller, REALTIME_EVENTS.TYPING);
    intruder.emit(REALTIME_EVENTS.TYPING, { threadId: 't1', typing: true });
    expect(await silent).toBe(true);
  });

  it('ignores malformed events', async () => {
    const atSeller = await ctx.as(seller);
    const fromBuyer = await ctx.as(buyer);
    const silent = ctx.silent(atSeller, REALTIME_EVENTS.TYPING);
    fromBuyer.emit(REALTIME_EVENTS.TYPING, { threadId: 5 });
    fromBuyer.emit(REALTIME_EVENTS.READ, 'nonsense');
    expect(await silent).toBe(true);
    expect(ctx.markRead).not.toHaveBeenCalled();
  });

  it('marks a thread read when the client says it has it open', async () => {
    const fromBuyer = await ctx.as(buyer);
    fromBuyer.emit(REALTIME_EVENTS.READ, { threadId: 't1' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(ctx.markRead).toHaveBeenCalledWith('t1', buyer);
  });

  it('stops relaying once a socket exceeds its event budget', async () => {
    const fromBuyer = await ctx.as(buyer);
    const atSeller = await ctx.as(seller);
    let seen = 0;
    atSeller.on(REALTIME_EVENTS.TYPING, () => (seen += 1));
    for (let i = 0; i < REALTIME.MAX_EVENTS_PER_WINDOW + 20; i += 1) {
      fromBuyer.emit(REALTIME_EVENTS.TYPING, { threadId: 't1', typing: i % 2 === 0 });
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(seen).toBe(REALTIME.MAX_EVENTS_PER_WINDOW);
  });
});
