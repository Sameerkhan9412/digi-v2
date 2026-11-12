import { HttpStatus, type INestApplication, VersioningType } from '@nestjs/common';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import {
  API_PREFIX,
  API_VERSION,
  APP_NAME,
  ERROR_CODES,
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ID_HEADER,
} from '@digimart/shared';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppException } from './common/errors/app.exception';
import { applyZodSchemas } from './common/zod/zod-openapi';
import { type ApiEnv } from './config/env';

/**
 * Nest rewrites body-parser SyntaxErrors into a generic BadRequestException, losing the
 * error type. Map body-parser failures to stable codes before Nest sees them.
 */
function bodyParserErrorMapper(
  err: unknown,
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const type =
    typeof err === 'object' && err !== null ? (err as { type?: unknown }).type : undefined;
  if (type === 'entity.parse.failed') {
    next(
      new AppException(
        ERROR_CODES.INVALID_JSON,
        'Request body is not valid JSON.',
        HttpStatus.BAD_REQUEST,
      ),
    );
    return;
  }
  if (type === 'entity.too.large') {
    next(
      new AppException(
        ERROR_CODES.PAYLOAD_TOO_LARGE,
        'Request body is too large.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      ),
    );
    return;
  }
  next(err);
}

/** Routes: /api/v1/... for the versioned API; /health and /ready stay at the root. */
export function configureRouting(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health', 'ready'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_VERSION });
}

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle(`${APP_NAME} API`)
    .setDescription(
      [
        'REST API for the Digimart 360 B2B marketplace, shared by the web app, the Android app and seller sites.',
        '',
        '- Success responses: `{ "data": ..., "meta": { ... } }`',
        '- Error responses: `{ "error": { "code", "message", "details" }, "requestId" }`',
        '- Auth: `Authorization: Bearer <accessToken>`',
        '- Lists: cursor pagination with `?cursor=&limit=` (max 50) and `meta.nextCursor`',
      ].join('\n'),
    )
    .setVersion(`${API_VERSION}.0.0`)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'accessToken')
    .build();
  const document = SwaggerModule.createDocument(app, config, {
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey.replace(/Controller$/, '')}_${methodKey}`,
  });
  return applyZodSchemas(document);
}

/** Middleware, security and docs shared by main.ts and the e2e tests. */
export function configureApp(app: NestExpressApplication, env: ApiEnv): void {
  app.useLogger(app.get(Logger));
  app.flushLogs();

  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', IDEMPOTENCY_KEY_HEADER, REQUEST_ID_HEADER],
    exposedHeaders: [REQUEST_ID_HEADER],
    maxAge: 600,
  });
  app.useBodyParser('json', { limit: env.BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: env.BODY_LIMIT, extended: true });
  app.use(bodyParserErrorMapper);

  configureRouting(app);

  if (env.SWAGGER_ENABLED) {
    SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app), {
      jsonDocumentUrl: 'api/docs-json',
      customSiteTitle: `${APP_NAME} API docs`,
      swaggerOptions: { persistAuthorization: true },
    });
  }

  app.enableShutdownHooks();
}
