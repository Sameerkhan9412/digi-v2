import { loadApiEnv } from '../config/env';
import { testEnvSource } from '../testing/env.fixture';
import { type PrismaService } from '../prisma/prisma.service';
import { type RedisService } from '../redis/redis.service';
import { HealthService } from './health.service';

const env = loadApiEnv({ ...testEnvSource, APP_VERSION: 'abc1234' });

function makeService(db: () => Promise<unknown>, redis: () => Promise<string>): HealthService {
  const prisma = { $queryRaw: jest.fn(db) } as unknown as PrismaService;
  const redisService = { ping: jest.fn(redis) } as unknown as RedisService;
  return new HealthService(env, prisma, redisService);
}

describe('HealthService', () => {
  it('reports liveness with version and environment', () => {
    const service = makeService(
      () => Promise.resolve(1),
      () => Promise.resolve('PONG'),
    );
    expect(service.liveness()).toMatchObject({
      status: 'ok',
      service: 'api',
      version: 'abc1234',
      environment: 'development',
    });
  });

  it('is ready when every dependency answers', async () => {
    const service = makeService(
      () => Promise.resolve(1),
      () => Promise.resolve('PONG'),
    );
    const result = await service.readiness();
    expect(result.status).toBe('ok');
    expect(result.checks.map((c) => [c.name, c.status])).toEqual([
      ['database', 'up'],
      ['redis', 'up'],
    ]);
  });

  it('is unavailable when a dependency fails, without exposing the error', async () => {
    const service = makeService(
      () => Promise.reject(new Error('ECONNREFUSED db.internal:5432')),
      () => Promise.resolve('PONG'),
    );
    const result = await service.readiness();
    expect(result.status).toBe('unavailable');
    expect(result.checks[0]).toEqual({
      name: 'database',
      status: 'down',
      latencyMs: expect.any(Number),
    });
    expect(JSON.stringify(result)).not.toContain('db.internal');
  });
});
