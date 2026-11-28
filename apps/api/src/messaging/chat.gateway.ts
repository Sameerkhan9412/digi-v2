import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import {
  handshakeAuthSchema,
  readInSchema,
  REALTIME,
  REALTIME_EVENTS,
  type TypingEvent,
  typingInSchema,
  userRoom,
} from '@digimart/shared';
import { type Server, type Socket } from 'socket.io';
import { AccessRevocationService } from '../auth/access-revocation.service';
import { type AuthUser } from '../auth/auth.types';
import { TokenService } from '../auth/token.service';
import { RealtimeService } from '../realtime/realtime.service';
import { TicketService } from '../realtime/ticket.service';
import { MessagingService } from './messaging.service';

/** What the gateway remembers per socket. */
interface SocketData {
  user: AuthUser;
  /** Event budget for the current window. */
  windowStart: number;
  events: number;
  /** Thread id to who gets told and under what name, cached so typing skips the database. */
  threads: Map<string, { counterpartId: string | null; name: string; until: number }>;
}

const THREAD_CACHE_MS = 5 * 60_000;

/**
 * Live channel for conversations (ADR-0026). It only pushes: messages are sent through the REST
 * endpoint, which stores them first; sockets then deliver them. Clients that never connect, or
 * lose the connection, keep working by polling.
 *
 * Handshake `auth`: `{ ticket }` (web, from `POST /realtime/ticket`) or `{ token }` (native apps,
 * the access token). Each socket joins the room of its user, which is how events reach every
 * device and, through the Redis adapter, every API instance.
 */
@WebSocketGateway({ path: REALTIME.PATH })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly realtime: RealtimeService,
    private readonly tickets: TicketService,
    private readonly tokens: TokenService,
    private readonly revocations: AccessRevocationService,
    private readonly messaging: MessagingService,
  ) {}

  afterInit(server: Server): void {
    this.realtime.attach(server);
    server.use((socket, next) => {
      this.authenticate(socket).then(
        (user) => {
          socket.data = {
            user,
            windowStart: Date.now(),
            events: 0,
            threads: new Map(),
          } satisfies SocketData;
          next();
        },
        () => next(new Error('UNAUTHORIZED')),
      );
    });
  }

  handleConnection(socket: Socket): void {
    const { user } = socket.data as SocketData;
    void socket.join(userRoom(user.id));
  }

  private async authenticate(socket: Socket): Promise<AuthUser> {
    const parsed = handshakeAuthSchema.safeParse(socket.handshake.auth);
    if (!parsed.success) throw new Error('bad handshake');
    const user = parsed.data.ticket
      ? await this.tickets.redeem(parsed.data.ticket)
      : this.tokens.verifyAccessToken(parsed.data.token ?? '');
    if (!user) throw new Error('unknown ticket');
    if (await this.revocations.isBlocked(user.id)) throw new Error('blocked');
    return user;
  }

  /** Per-socket rate limit and block check shared by the client events. */
  private async allow(socket: Socket): Promise<SocketData | null> {
    const data = socket.data as SocketData;
    const now = Date.now();
    if (now - data.windowStart > REALTIME.EVENT_WINDOW_MS) {
      data.windowStart = now;
      data.events = 0;
    }
    data.events += 1;
    if (data.events > REALTIME.MAX_EVENTS_PER_WINDOW) return null;
    if (await this.revocations.isBlocked(data.user.id)) {
      socket.disconnect(true);
      return null;
    }
    return data;
  }

  @SubscribeMessage(REALTIME_EVENTS.TYPING)
  async typing(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const parsed = typingInSchema.safeParse(body);
    const data = parsed.success ? await this.allow(socket) : null;
    if (!parsed.success || !data) return;
    try {
      const { threadId, typing } = parsed.data;
      let known = data.threads.get(threadId);
      if (!known || known.until < Date.now()) {
        const { thread, role } = await this.messaging.access(threadId, data.user);
        known = {
          counterpartId: this.messaging.counterpartId(thread, role),
          name: role === 'seller' ? thread.company.name : thread.name,
          until: Date.now() + THREAD_CACHE_MS,
        };
        data.threads.set(threadId, known);
      }
      if (!known.counterpartId) return;
      const event: TypingEvent = { threadId, typing, name: known.name };
      this.realtime.emitToUser(known.counterpartId, REALTIME_EVENTS.TYPING, event);
    } catch {
      // Not a participant (or the thread is gone): say nothing, reveal nothing.
    }
  }

  @SubscribeMessage(REALTIME_EVENTS.READ)
  async read(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const parsed = readInSchema.safeParse(body);
    const data = parsed.success ? await this.allow(socket) : null;
    if (!parsed.success || !data) return;
    try {
      await this.messaging.markRead(parsed.data.threadId, data.user);
    } catch (error) {
      this.logger.debug(`read ignored: ${(error as Error).message}`);
    }
  }
}
