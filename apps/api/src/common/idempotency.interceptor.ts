import { createHash } from 'node:crypto';
import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  SetMetadata,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, IDEMPOTENCY_KEY_HEADER } from '@digimart/shared';
import type { Request, Response } from 'express';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { RedisService } from '../redis/redis.service';
import { AppException } from './errors/app.exception';

const IDEMPOTENT_KEY = 'idempotent';
const RESULT_TTL_SECONDS = 24 * 3600;
const LOCK_TTL_SECONDS = 60;
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

interface StoredResult {
  state: 'done';
  status: number;
  bodyHash: string;
  /** The controller's return value (the envelope interceptor wraps it again on replay). */
  value: unknown;
}

interface Lock {
  state: 'pending';
  bodyHash: string;
}

/**
 * Safe retries for create endpoints called from flaky mobile networks (brief: Idempotency-Key
 * on enquiries, requirements, quotations). With the header set, the first request runs and
 * its result is stored for 24 h per caller; a retry with the same key and body gets the same
 * result without creating a duplicate. The same key with a different body is rejected.
 * Without the header, the endpoint behaves normally.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.reflector.get<boolean>(IDEMPOTENT_KEY, context.getHandler())) return next.handle();
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const header = req.headers[IDEMPOTENCY_KEY_HEADER];
    if (typeof header !== 'string') return next.handle();
    if (!KEY_PATTERN.test(header)) {
      throw new AppException(
        ERROR_CODES.VALIDATION_FAILED,
        'Idempotency-Key must be 8–100 letters, digits, "-" or "_".',
        HttpStatus.BAD_REQUEST,
        [{ path: IDEMPOTENCY_KEY_HEADER, message: 'Invalid format' }],
      );
    }
    const caller = req.user?.id ?? `ip:${req.ip ?? 'unknown'}`;
    const route = (req.route as { path?: string } | undefined)?.path ?? req.path;
    const key = `idem:${req.method}:${route}:${caller}:${header}`;
    const bodyHash = createHash('sha256')
      .update(JSON.stringify(req.body ?? {}))
      .digest('hex');
    return from(this.run(key, bodyHash, res, next));
  }

  private async run(
    key: string,
    bodyHash: string,
    res: Response,
    next: CallHandler,
  ): Promise<unknown> {
    const client = this.redis.client;
    const lock: Lock = { state: 'pending', bodyHash };
    const acquired = await client
      .set(key, JSON.stringify(lock), 'EX', LOCK_TTL_SECONDS, 'NX')
      .catch(() => 'OK');

    if (acquired !== 'OK') {
      const raw = await client.get(key).catch(() => null);
      const existing = raw ? (JSON.parse(raw) as StoredResult | Lock) : null;
      if (existing && existing.bodyHash !== bodyHash) {
        throw new AppException(
          ERROR_CODES.IDEMPOTENCY_KEY_REUSED,
          'This Idempotency-Key was already used with a different request.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      if (existing?.state === 'done') {
        res.status(existing.status);
        res.setHeader('idempotent-replayed', 'true');
        return existing.value;
      }
      throw new AppException(
        ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
        'The original request is still being processed. Retry shortly.',
        HttpStatus.CONFLICT,
      );
    }

    try {
      const value: unknown = await lastValueFrom(next.handle(), { defaultValue: null });
      const stored: StoredResult = { state: 'done', status: res.statusCode, bodyHash, value };
      await client
        .set(key, JSON.stringify(stored), 'EX', RESULT_TTL_SECONDS)
        .catch(() => undefined);
      return value;
    } catch (error) {
      // Failed requests may be retried with the same key.
      await client.del(key).catch(() => undefined);
      throw error;
    }
  }
}

/** Marks a create endpoint as safe to retry with an `Idempotency-Key` header. */
export function Idempotent() {
  return applyDecorators(
    SetMetadata(IDEMPOTENT_KEY, true),
    UseInterceptors(IdempotencyInterceptor),
  );
}
