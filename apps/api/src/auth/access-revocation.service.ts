import { Injectable, Logger } from '@nestjs/common';
import { AUTH_RULES } from '@digimart/shared';
import { RedisService } from '../redis/redis.service';

const key = (userId: string) => `auth:blocked:${userId}`;

/**
 * Makes "block user" take effect at once (ADR-0012). Access tokens are stateless JWTs that
 * live up to 15 minutes, so blocking also writes a Redis marker that outlives any token issued
 * before the block. The JWT guard checks it on every authenticated request (one GET).
 *
 * If Redis is unreachable the check fails open: refresh tokens are already revoked in
 * PostgreSQL, so the worst case is the old 15-minute window.
 */
@Injectable()
export class AccessRevocationService {
  private readonly logger = new Logger(AccessRevocationService.name);

  constructor(private readonly redis: RedisService) {}

  async block(userId: string): Promise<void> {
    // Longer than any access token issued before now can live.
    const ttl = AUTH_RULES.ACCESS_TOKEN_TTL_SECONDS + 120;
    await this.redis.client
      .set(key(userId), '1', 'EX', ttl)
      .catch((error: Error) =>
        this.logger.warn({ userId, err: error.message }, 'Could not write block marker'),
      );
  }

  async unblock(userId: string): Promise<void> {
    await this.redis.client.del(key(userId)).catch(() => undefined);
  }

  async isBlocked(userId: string): Promise<boolean> {
    try {
      return (await this.redis.client.exists(key(userId))) === 1;
    } catch {
      return false;
    }
  }
}
