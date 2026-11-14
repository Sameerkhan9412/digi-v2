import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { type ApiEnv, ENV } from '../config/env';

/**
 * Shared Redis connection for caching and readiness checks. Commands fail fast while
 * Redis is down (no offline queue) instead of hanging requests.
 * BullMQ producers and the throttler get their own connections in later phases.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private lastErrorLog = 0;
  readonly client: Redis;

  constructor(@Inject(ENV) env: ApiEnv) {
    this.client = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      retryStrategy: (times) => Math.min(times * 200, 5_000),
    });
    this.client.on('error', (error: Error) => {
      const now = Date.now();
      if (now - this.lastErrorLog > 30_000) {
        this.lastErrorLog = now;
        this.logger.warn(`Redis connection error: ${error.message}`);
      }
    });
  }

  onModuleInit(): void {
    // Do not block startup on Redis; readiness reports it until it is reachable.
    this.client.connect().catch(() => undefined);
  }

  async ping(): Promise<string> {
    // Right after startup the connection is still being made; wait for it rather than failing.
    if (this.client.status === 'connecting' || this.client.status === 'connect') {
      await new Promise<void>((resolve, reject) => {
        const done = (error?: Error) => {
          this.client.off('ready', onReady);
          this.client.off('end', onEnd);
          if (error) reject(error);
          else resolve();
        };
        const onReady = () => done();
        const onEnd = () => done(new Error('Redis connection closed'));
        this.client.once('ready', onReady);
        this.client.once('end', onEnd);
      });
    }
    return this.client.ping();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'end') return;
    await this.client.quit().catch(() => this.client.disconnect());
  }
}

@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
