import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import {
  type ApiErrorBody,
  type ApiErrorResponse,
  ERROR_CODES,
  errorCodeForStatus,
  REQUEST_ID_HEADER,
} from '@digimart/shared';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import type { Request, Response } from 'express';
import { AppException } from '../errors/app.exception';

interface ErrorMapping {
  status: number;
  body: ApiErrorBody;
}

/** Errors raised by Express middleware (body-parser) carry `status` and `type` but are not HttpExceptions. */
interface MiddlewareError {
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
  expose?: unknown;
  message?: unknown;
}

export function toErrorMapping(exception: unknown): ErrorMapping {
  if (exception instanceof AppException) {
    return {
      status: exception.getStatus(),
      body: {
        code: exception.code,
        message: exception.message,
        ...(exception.details ? { details: exception.details } : {}),
      },
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const response = exception.getResponse();
    let message = exception.message;
    let details: unknown[] | undefined;
    if (typeof response === 'object' && response !== null && 'message' in response) {
      const raw: unknown = response.message;
      if (Array.isArray(raw)) {
        details = raw;
        message = 'Request validation failed.';
      } else if (typeof raw === 'string') {
        message = raw;
      }
    }
    const isUnknownRoute =
      status === 404 && /^Cannot (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) /.test(message);
    return {
      status,
      body: {
        code: isUnknownRoute ? ERROR_CODES.ROUTE_NOT_FOUND : errorCodeForStatus(status),
        message: status >= 500 ? 'An unexpected error occurred.' : message,
        ...(details ? { details } : {}),
      },
    };
  }

  if (typeof exception === 'object' && exception !== null) {
    const err = exception as MiddlewareError;
    const status = typeof err.status === 'number' ? err.status : err.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      if (err.type === 'entity.too.large') {
        return {
          status,
          body: { code: ERROR_CODES.PAYLOAD_TOO_LARGE, message: 'Request body is too large.' },
        };
      }
      if (err.type === 'entity.parse.failed') {
        return {
          status,
          body: { code: ERROR_CODES.INVALID_JSON, message: 'Request body is not valid JSON.' },
        };
      }
      return {
        status,
        body: {
          code: errorCodeForStatus(status),
          message:
            err.expose === true && typeof err.message === 'string' ? err.message : 'Bad request.',
        },
      };
    }
  }

  // Database unreachable or connection pool exhausted: retryable, not a bug.
  if (
    exception instanceof Prisma.PrismaClientInitializationError ||
    (exception instanceof Prisma.PrismaClientKnownRequestError &&
      ['P1001', 'P1002', 'P1017', 'P2024'].includes(exception.code))
  ) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      body: {
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'The service is temporarily unavailable. Please try again shortly.',
      },
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: { code: ERROR_CODES.INTERNAL_ERROR, message: 'An unexpected error occurred.' },
  };
}

function requestIdOf(req: Request): string {
  const id = (req as Request & { id?: unknown }).id;
  if (typeof id === 'string' || typeof id === 'number') return String(id);
  const header = req.headers[REQUEST_ID_HEADER];
  return typeof header === 'string' ? header : 'unknown';
}

/** Turns every thrown error into the stable error envelope. Never leaks internals on 5xx. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const { status, body } = toErrorMapping(exception);
    const requestId = requestIdOf(req);

    if (status >= 500) {
      this.logger.error(
        { err: exception, requestId, method: req.method, url: req.originalUrl },
        'Unhandled error',
      );
      // No-op unless SENTRY_DSN is set. The request id links the Sentry issue to our logs.
      Sentry.withScope((scope) => {
        scope.setTag('requestId', requestId);
        scope.setTag('status', String(status));
        scope.setContext('route', { method: req.method, path: req.path });
        Sentry.captureException(exception);
      });
    }

    if (res.headersSent) return;
    const payload: ApiErrorResponse = { error: body, requestId };
    res.status(status).json(payload);
  }
}
