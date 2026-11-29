import { Global, Module } from '@nestjs/common';
import {
  appEnvSchema,
  booleanString,
  logLevelSchema,
  nodeEnvSchema,
  parseEnv,
  portSchema,
  postgresUrl,
  redisUrl,
  sentryEnv,
} from '@digimart/shared';
import { z } from 'zod';

export const workerEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  APP_ENV: appEnvSchema,
  APP_VERSION: z.string().min(1).default('dev'),
  LOG_LEVEL: logLevelSchema,
  DATABASE_URL: postgresUrl,
  REDIS_URL: redisUrl,
  /** Port for the /health and /ready probes only; the worker serves no public traffic. */
  WORKER_PORT: portSchema.default(4001),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),

  /** smtp://user:pass@host:port or smtps://… (local: Mailpit on smtp://localhost:1025). */
  SMTP_URL: z.url({ protocol: /^smtps?$/, error: 'must be an smtp:// or smtps:// URL' }),
  MAIL_FROM: z.string().min(3).default('Digimart 360 <no-reply@digimart360.com>'),
  /** Public web origin, used for links inside emails. */
  WEB_URL: z.url().default('http://localhost:3000'),
  WHATSAPP_ENABLED: booleanString.default(false),
  /** Mobile push through the Expo push service. Turn off to skip sending (e.g. in tests). */
  PUSH_ENABLED: booleanString.default(true),
  /** Optional Expo access token; only needed if enhanced push security is switched on in Expo. */
  EXPO_ACCESS_TOKEN: z.string().min(10).optional(),

  /** Error tracking (ADR-0013); read by src/instrument.ts, validated here. */
  ...sentryEnv,
  SENTRY_TRACES_SAMPLE_RATE: sentryEnv.SENTRY_TRACES_SAMPLE_RATE.default(0),

  /** Daily buy-lead digest schedule (cron, Asia/Kolkata). Default 09:00 IST. */
  DIGEST_CRON: z.string().min(9).default('0 9 * * *'),
  /** Daily billing run: renewals, expiries, reminders, credit expiry (Asia/Kolkata). */
  BILLING_CRON: z.string().min(9).default('0 7 * * *'),

  /** Smart TeleCRM (ADR-0028). Off by default; the first deploy switches it on. */
  CRM_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** How often (seconds) new customer facts are collected and scored. */
  CRM_TICK_SECONDS: z.coerce.number().int().min(10).default(30),
  /** Daily CRM run (cron, Asia/Kolkata). */
  CRM_DAILY_CRON: z.string().min(9).default('30 6 * * *'),

  /** Custom-domain checks (ADR-0019): how often to look at domains waiting for DNS (cron). */
  DOMAINS_CRON: z.string().min(9).default('*/5 * * * *'),
  /** Search index (ADR-0020). Without MEILI_HOST the worker does not index anything. */
  MEILI_HOST: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.url().optional()),
  /** Admin key: the worker creates indexes, applies settings and writes documents. */
  MEILI_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  /** Incremental sync: how often to copy changed rows into the index (cron). */
  SEARCH_SYNC_CRON: z.string().min(9).default('* * * * *'),
  /** Nightly check that removes index entries whose row is gone or no longer public (cron). */
  SEARCH_RECONCILE_CRON: z.string().min(9).default('15 3 * * *'),

  /** Seller sites: root domain for subdomains, and the CNAME target sellers point at. */
  SITES_ROOT_DOMAIN: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+$/, 'must be a bare domain such as digimart360.com')
    .default('localhost'),
  SITES_CNAME_TARGET: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => v || undefined),

  /** Cloudinary credentials for deleting assets. Optional: media jobs fail without retry when unset. */
  CLOUDINARY_CLOUD_NAME: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  CLOUDINARY_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  CLOUDINARY_API_SECRET: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  /** Root folder, the same value as the API's: uploaded photos land in the seller's folder there. */
  CLOUDINARY_FOLDER: z
    .string()
    .trim()
    .regex(/^([a-z0-9/_-]+)?$/, 'lower-case letters, digits, / _ - only')
    .optional()
    .transform((v) => v || undefined),
});

export type WorkerEnv = z.output<typeof workerEnvSchema>;

export const ENV = Symbol('WORKER_ENV');

export function loadWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return parseEnv(workerEnvSchema, source, 'worker');
}

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadWorkerEnv() }],
  exports: [ENV],
})
export class EnvModule {}
