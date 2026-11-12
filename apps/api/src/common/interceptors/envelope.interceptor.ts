import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type ApiMeta, type ApiSuccess } from '@digimart/shared';
import { map, type Observable } from 'rxjs';

/**
 * Return `new Envelope(data, meta)` from a controller to set `meta` (e.g. pagination).
 * Returning a plain value is wrapped as `{ data: value, meta: {} }`.
 */
export class Envelope<T, M extends ApiMeta = ApiMeta> {
  constructor(
    readonly data: T,
    readonly meta: M = {} as M,
  ) {}
}

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<ApiSuccess<unknown>> {
    return next.handle().pipe(
      map((value: unknown) => {
        if (value instanceof Envelope) {
          const envelope = value as Envelope<unknown>;
          return { data: envelope.data, meta: envelope.meta };
        }
        return { data: value ?? null, meta: {} };
      }),
    );
  }
}
