import { Controller, Get, HttpException, HttpStatus, Inject } from '@nestjs/common';
import { ENV, type WorkerEnv } from '../config/env';
import { EmailProcessor } from '../email/email.processor';
import { LeadsProcessor } from '../leads/leads.processor';
import { MediaProcessor } from '../media/media.processor';
import { NotificationsProcessor } from '../notifications/notifications.processor';
import { PrismaService } from '../prisma/prisma.service';
import { SystemProcessor } from '../processors/system.processor';
import { RedisConnection } from '../redis/redis-connection';

const PROBE_TIMEOUT_MS = 2_000;

/** Container probes only. Responses use the same `{ data, meta }` envelope as the API. */
@Controller()
export class HealthController {
  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly system: SystemProcessor,
    private readonly email: EmailProcessor,
    private readonly notifications: NotificationsProcessor,
    private readonly leads: LeadsProcessor,
    private readonly media: MediaProcessor,
    private readonly prisma: PrismaService,
  ) {}

  @Get('health')
  health() {
    return {
      data: {
        status: 'ok',
        service: 'worker',
        version: this.env.APP_VERSION,
        environment: this.env.APP_ENV,
        uptimeSeconds: Math.round(process.uptime() * 10) / 10,
      },
      meta: {},
    };
  }

  @Get('ready')
  async ready() {
    // BullMQ connections queue commands while Redis is down, so every probe gets a deadline.
    const within = <T>(probe: Promise<T>) =>
      Promise.race([
        probe.then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PROBE_TIMEOUT_MS)),
      ]).catch(() => false);
    const [redisUp, databaseUp] = await Promise.all([
      within(this.redis.client.ping()),
      within(this.prisma.$queryRaw`SELECT 1`),
    ]);
    const checks = [
      { name: 'database', status: databaseUp ? 'up' : 'down' },
      { name: 'redis', status: redisUp ? 'up' : 'down' },
      {
        name: 'queues',
        status: [this.system, this.email, this.notifications, this.leads, this.media].every((w) =>
          w.isRunning(),
        )
          ? 'up'
          : 'down',
      },
    ];
    if (checks.some((c) => c.status === 'down')) {
      throw new HttpException(
        {
          error: {
            code: 'SERVICE_NOT_READY',
            message: 'One or more dependencies are unavailable.',
            details: checks,
          },
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { data: { status: 'ok', checks }, meta: {} };
  }
}
