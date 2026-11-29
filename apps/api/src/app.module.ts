import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { REQUEST_ID_HEADER } from '@digimart/shared';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module';
import { CrmModule } from './crm/crm.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuthModule } from './auth/auth.module';
import { FlipbooksModule } from './flipbooks/flipbooks.module';
import { SitesModule } from './sites/sites.module';
import { BillingModule } from './billing/billing.module';
import { AppThrottlerGuard, JwtAuthGuard, RolesGuard } from './auth/guards';
import { CatalogModule } from './catalog/catalog.module';
import { CmsModule } from './cms/cms.module';
import { CompaniesModule } from './companies/companies.module';
import { LeadsModule } from './leads/leads.module';
import { MediaModule } from './media/media.module';
import { MessagingModule } from './messaging/messaging.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RealtimeModule } from './realtime/realtime.module';
import { QuotationsModule } from './quotations/quotations.module';
import { SearchModule } from './search/search.module';
import { SellerModule } from './seller/seller.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { EnvelopeInterceptor } from './common/interceptors/envelope.interceptor';
import { type ApiEnv, ENV, EnvModule } from './config/env';
import { RedisThrottlerStorage } from './common/throttler/redis-throttler.storage';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.service';
import { QueueModule } from './queue/mail.queue';
import { RedisModule, RedisService } from './redis/redis.service';
import { UsersModule } from './users/users.module';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,128}$/;
const PROBE_PATHS = new Set(['/health', '/ready']);

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: ApiEnv) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          base: { service: 'api', env: env.APP_ENV, version: env.APP_VERSION },
          // Accept a well-formed incoming id (from nginx / the client), otherwise mint one.
          genReqId: (req, res) => {
            const incoming = req.headers[REQUEST_ID_HEADER];
            const id =
              typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
                ? incoming
                : randomUUID();
            res.setHeader(REQUEST_ID_HEADER, id);
            return id;
          },
          redact: {
            paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
            censor: '[redacted]',
          },
          autoLogging: { ignore: (req) => PROBE_PATHS.has(req.url ?? '') },
          transport:
            env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true, colorize: true } }
              : undefined,
        },
      }),
    }),
    PrismaModule,
    RedisModule,
    AnalyticsModule,
    QueueModule,
    ThrottlerModule.forRootAsync({
      inject: [ENV, RedisService],
      useFactory: (env: ApiEnv, redis: RedisService) => ({
        // Default: 120 requests/minute per user (signed in) or per IP. Routes tighten this.
        throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
        storage: new RedisThrottlerStorage(redis.client),
        skipIf: () => !env.RATE_LIMIT_ENABLED,
      }),
    }),
    HealthModule,
    AuthModule,
    UsersModule,
    SearchModule,
    CatalogModule,
    CompaniesModule,
    NotificationsModule,
    MediaModule,
    RealtimeModule,
    MessagingModule,
    LeadsModule,
    QuotationsModule,
    SellerModule,
    CmsModule,
    SitesModule,
    FlipbooksModule,
    BillingModule,
    AdminModule,
    CrmModule,
  ],
  providers: [
    // Guard order matters: authenticate, then rate-limit (per user when known), then roles.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
  ],
})
export class AppModule {}
