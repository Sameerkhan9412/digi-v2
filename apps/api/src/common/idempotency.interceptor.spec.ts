import { type CallHandler, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '@digimart/shared';
import { lastValueFrom, of, throwError } from 'rxjs';
import { type RedisService } from '../redis/redis.service';
import { AppException } from './errors/app.exception';
import { IdempotencyInterceptor } from './idempotency.interceptor';

/** Minimal in-memory Redis for SET NX / GET / DEL. */
function fakeRedis() {
  const store = new Map<string, string>();
  return {
    store,
    client: {
      set: jest.fn((key: string, value: string, ...args: unknown[]) => {
        if (args.includes('NX') && store.has(key)) return Promise.resolve(null);
        store.set(key, value);
        return Promise.resolve('OK');
      }),
      get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
      del: jest.fn((key: string) => Promise.resolve(store.delete(key) ? 1 : 0)),
    },
  };
}

function context(headers: Record<string, string>, body: unknown) {
  const res = { statusCode: 201, status: jest.fn(), setHeader: jest.fn() };
  const req = {
    method: 'POST',
    path: '/api/v1/enquiries',
    route: { path: '/api/v1/enquiries' },
    headers,
    body,
    ip: '203.0.113.9',
    user: { id: 'u1' },
  };
  const ctx = {
    getHandler: () => () => undefined,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  return { ctx, res };
}

function setup() {
  const redis = fakeRedis();
  const reflector = { get: jest.fn().mockReturnValue(true) } as unknown as Reflector;
  const interceptor = new IdempotencyInterceptor(reflector, redis as unknown as RedisService);
  return { interceptor, redis };
}

const handler = (value: unknown): CallHandler & { calls: number } => {
  const h = {
    calls: 0,
    handle: () => {
      h.calls += 1;
      return of(value);
    },
  };
  return h;
};

describe('IdempotencyInterceptor', () => {
  it('passes through when no key is sent', async () => {
    const { interceptor } = setup();
    const h = handler({ id: 'e1' });
    await lastValueFrom(interceptor.intercept(context({}, {}).ctx, h));
    await lastValueFrom(interceptor.intercept(context({}, {}).ctx, h));
    expect(h.calls).toBe(2);
  });

  it('replays the stored result for the same key and body', async () => {
    const { interceptor } = setup();
    const h = handler({ id: 'e1' });
    const first = await lastValueFrom(
      interceptor.intercept(context({ 'idempotency-key': 'retry-key-0001' }, { a: 1 }).ctx, h),
    );
    const replay = context({ 'idempotency-key': 'retry-key-0001' }, { a: 1 });
    const second = await lastValueFrom(interceptor.intercept(replay.ctx, h));
    expect(first).toEqual({ id: 'e1' });
    expect(second).toEqual({ id: 'e1' });
    expect(h.calls).toBe(1);
    expect(replay.res.status).toHaveBeenCalledWith(201);
    expect(replay.res.setHeader).toHaveBeenCalledWith('idempotent-replayed', 'true');
  });

  it('rejects the same key with a different body', async () => {
    const { interceptor } = setup();
    await lastValueFrom(
      interceptor.intercept(
        context({ 'idempotency-key': 'retry-key-0002' }, { a: 1 }).ctx,
        handler({}),
      ),
    );
    await expect(
      lastValueFrom(
        interceptor.intercept(
          context({ 'idempotency-key': 'retry-key-0002' }, { a: 2 }).ctx,
          handler({}),
        ),
      ),
    ).rejects.toMatchObject({ code: ERROR_CODES.IDEMPOTENCY_KEY_REUSED });
  });

  it('reports a request still in flight', async () => {
    const { interceptor, redis } = setup();
    const ctx = context({ 'idempotency-key': 'retry-key-0003' }, {});
    redis.store.set(
      `idem:POST:/api/v1/enquiries:u1:retry-key-0003`,
      JSON.stringify({
        state: 'pending',
        bodyHash: '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a',
      }),
    );
    await expect(lastValueFrom(interceptor.intercept(ctx.ctx, handler({})))).rejects.toMatchObject({
      code: ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
    });
  });

  it('releases the key when the request fails so the client can retry', async () => {
    const { interceptor, redis } = setup();
    const failing = { handle: () => throwError(() => new AppException('X', 'boom')) };
    await expect(
      lastValueFrom(
        interceptor.intercept(context({ 'idempotency-key': 'retry-key-0004' }, {}).ctx, failing),
      ),
    ).rejects.toBeInstanceOf(AppException);
    expect(redis.store.size).toBe(0);
  });

  it('validates the key format', () => {
    const { interceptor } = setup();
    expect(() =>
      interceptor.intercept(context({ 'idempotency-key': 'bad key!' }, {}).ctx, handler({})),
    ).toThrow(AppException);
  });
});
