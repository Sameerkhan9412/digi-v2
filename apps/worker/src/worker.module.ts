import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { CrmProcessor } from './crm/crm.processor';
import { BillingProcessor } from './billing/billing.processor';
import { SearchProcessor } from './search/search.processor';
import { DomainsProcessor } from './sites/domains.processor';
import { ENV, EnvModule, type WorkerEnv } from './config/env';
import { EmailProcessor } from './email/email.processor';
import { MailerService } from './email/mailer.service';
import { HealthController } from './health/health.controller';
import { LeadMatcher } from './leads/lead-matcher';
import { LeadsProcessor } from './leads/leads.processor';
import { MediaProcessor } from './media/media.processor';
import { ProductImageImporter } from './media/product-images';
import { NotificationDispatcher } from './notifications/dispatcher';
import { PushService } from './notifications/push.service';
import { NotificationsProcessor } from './notifications/notifications.processor';
import { PrismaModule } from './prisma/prisma.service';
import { SystemProcessor } from './processors/system.processor';
import { RedisModule } from './redis/redis-connection';

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: WorkerEnv) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          base: { service: 'worker', env: env.APP_ENV, version: env.APP_VERSION },
          autoLogging: false, // only probes hit this HTTP server
          transport:
            env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true, colorize: true } }
              : undefined,
        },
      }),
    }),
    RedisModule,
    PrismaModule,
  ],
  controllers: [HealthController],
  providers: [
    SystemProcessor,
    MailerService,
    EmailProcessor,
    NotificationDispatcher,
    PushService,
    NotificationsProcessor,
    LeadMatcher,
    LeadsProcessor,
    ProductImageImporter,
    MediaProcessor,
    BillingProcessor,
    DomainsProcessor,
    SearchProcessor,
    CrmProcessor,
  ],
})
export class WorkerModule {}
