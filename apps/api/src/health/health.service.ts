import { Inject, Injectable, Logger } from '@nestjs/common';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import {
  type DependencyCheckDto,
  type DependencyName,
  type HealthDto,
  type ReadinessDto,
} from './dto/health.dto';

const CHECK_TIMEOUT_MS = 2_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  liveness(): HealthDto {
    return {
      status: 'ok',
      service: 'api',
      version: this.env.APP_VERSION,
      environment: this.env.APP_ENV,
      uptimeSeconds: Math.round(process.uptime() * 10) / 10,
      timestamp: new Date().toISOString(),
    };
  }

  async readiness(): Promise<ReadinessDto> {
    const checks = await Promise.all([
      this.check('database', () => this.prisma.$queryRaw`SELECT 1`),
      this.check('redis', () => this.redis.ping()),
    ]);
    return {
      status: checks.every((c) => c.status === 'up') ? 'ok' : 'unavailable',
      checks,
    };
  }

  private async check(
    name: DependencyName,
    probe: () => Promise<unknown>,
  ): Promise<DependencyCheckDto> {
    const started = performance.now();
    try {
      await withTimeout(probe(), CHECK_TIMEOUT_MS);
      return { name, status: 'up', latencyMs: Math.round(performance.now() - started) };
    } catch (error) {
      // Details go to logs only: they can contain hostnames.
      this.logger.warn(`Readiness check "${name}" failed: ${(error as Error).message}`);
      return { name, status: 'down', latencyMs: Math.round(performance.now() - started) };
    }
  }
}
