import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES, REALTIME, type RealtimeTicket } from '@digimart/shared';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { RedisService } from '../redis/redis.service';

const key = (ticket: string) => `rt:ticket:${createHash('sha256').update(ticket).digest('hex')}`;

/**
 * One-time socket tickets (ADR-0026). The web app keeps its access token in an httpOnly cookie
 * that scripts cannot read, so it asks the API (through the BFF, which adds the cookie) for a
 * ticket and hands that to the socket handshake. A ticket works once and expires in a minute,
 * so a leaked one is nearly useless, and the access token never reaches page JavaScript.
 */
@Injectable()
export class TicketService {
  constructor(private readonly redis: RedisService) {}

  async issue(user: AuthUser): Promise<RealtimeTicket> {
    const ticket = randomBytes(24).toString('base64url');
    try {
      await this.redis.client.set(
        key(ticket),
        JSON.stringify(user),
        'EX',
        REALTIME.TICKET_TTL_SECONDS,
      );
    } catch {
      throw new AppException(
        ERROR_CODES.REALTIME_UNAVAILABLE,
        'Live updates are unavailable right now.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { ticket, expiresIn: REALTIME.TICKET_TTL_SECONDS };
  }

  /** Atomically consumes a ticket; null when unknown, used or expired. */
  async redeem(ticket: string): Promise<AuthUser | null> {
    try {
      const raw = await this.redis.client.getdel(key(ticket));
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }
}
