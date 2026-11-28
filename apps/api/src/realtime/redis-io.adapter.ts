import { type INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { type ServerOptions } from 'socket.io';
import { type ApiEnv } from '../config/env';

/**
 * Socket.io over Redis (ADR-0026): an event emitted on one API instance reaches sockets held by
 * the others, so the API stays stateless behind a load balancer. CORS follows the HTTP API's
 * allow-list.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly pub: Redis;
  private readonly sub: Redis;

  constructor(
    app: INestApplicationContext,
    private readonly env: Pick<ApiEnv, 'REDIS_URL' | 'CORS_ORIGINS'>,
  ) {
    super(app);
    this.pub = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    this.sub = this.pub.duplicate();
    // A Redis outage must not crash the process; sockets reconnect when it returns.
    this.pub.on('error', () => undefined);
    this.sub.on('error', () => undefined);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, {
      ...options,
      cors: { origin: this.env.CORS_ORIGINS, credentials: true },
      // Idle proxies drop quiet connections; ping often enough to keep them open.
      pingInterval: 25_000,
      pingTimeout: 20_000,
      maxHttpBufferSize: 16 * 1024,
    }) as { adapter(factory: unknown): void };
    server.adapter(createAdapter(this.pub, this.sub));
    return server;
  }

  override async dispose(): Promise<void> {
    this.pub.disconnect();
    this.sub.disconnect();
    await super.dispose();
  }
}
