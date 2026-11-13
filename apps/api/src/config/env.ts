import { Global, Module } from '@nestjs/common';
import {
  appEnvSchema,
  booleanString,
  commaSeparatedList,
  logLevelSchema,
  nodeEnvSchema,
  parseEnv,
  portSchema,
  postgresUrl,
  redisUrl,
  GSTIN_PATTERN,
  sentryEnv,
} from '@digimart/shared';
import { z } from 'zod';

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    APP_ENV: appEnvSchema,
    APP_VERSION: z.string().min(1).default('dev'),
    PORT: portSchema.default(4000),
    LOG_LEVEL: logLevelSchema,
    DATABASE_URL: postgresUrl,
    REDIS_URL: redisUrl,
    CORS_ORIGINS: commaSeparatedList.default([]),
    SWAGGER_ENABLED: booleanString.default(true),
    BODY_LIMIT: z
      .string()
      .regex(/^\d+(b|kb|mb)$/i, 'must look like 100kb or 1mb')
      .default('1mb'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),

    // Seller sites (ADR-0017): sellers get <subdomain>.<SITES_ROOT_DOMAIN>.
    SITES_ROOT_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+$/, 'must be a bare domain such as digimart360.com')
      .default('localhost'),
    /** Custom domains (ADR-0019): sellers point a CNAME here. Defaults to sites.<SITES_ROOT_DOMAIN>. */
    SITES_CNAME_TARGET: optionalText,
    /** Public IPv4 of the edge server, shown to sellers who connect a bare domain (A record). */
    SITES_SERVER_IP: optionalText,

    // Search (ADR-0020). Without MEILI_HOST the API searches PostgreSQL, as in Phase 1.
    MEILI_HOST: z
      .string()
      .trim()
      .optional()
      .transform((v) => v || undefined)
      .pipe(z.url().optional()),
    /** A search-only key. The worker holds the admin key; the API never writes to the index. */
    MEILI_API_KEY: optionalText,

    // Auth (ADR-0004). Secrets: at least 32 random characters, different per environment.
    JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
    JWT_ISSUER: z.string().min(1).default('digimart360'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    OTP_HMAC_SECRET: z.string().min(32, 'must be at least 32 characters'),
    /** Google OAuth client ids allowed as ID-token audience (web + Android). Empty disables Google sign-in. */
    GOOGLE_CLIENT_IDS: commaSeparatedList.default([]),
    RATE_LIMIT_ENABLED: booleanString.default(true),

    // Payments: Razorpay (ADR-0014). All three or none; none disables checkout.
    RAZORPAY_KEY_ID: optionalText,
    RAZORPAY_KEY_SECRET: optionalText,
    /** Secret set on the webhook in the Razorpay dashboard (different from the key secret). */
    RAZORPAY_WEBHOOK_SECRET: optionalText,
    RAZORPAY_API_URL: z.url().default('https://api.razorpay.com'),

    // GST invoices: our legal identity (ADR-0014). Required when payments are enabled.
    INVOICE_LEGAL_NAME: optionalText,
    INVOICE_GSTIN: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => v || undefined)
      .pipe(z.string().regex(GSTIN_PATTERN, 'must be a valid 15-character GSTIN').optional()),
    INVOICE_ADDRESS: optionalText,
    INVOICE_EMAIL: z
      .string()
      .trim()
      .optional()
      .transform((v) => v || undefined)
      .pipe(z.email().optional()),
    /** Services Accounting Code printed on invoices; confirm with your accountant. */
    INVOICE_SAC: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'must be a 6-digit SAC')
      .default('998365'),
    INVOICE_PREFIX: z
      .string()
      .trim()
      .regex(/^[A-Z]{1,4}$/)
      .default('DM'),
    CREDIT_NOTE_PREFIX: z
      .string()
      .trim()
      .regex(/^[A-Z]{1,4}$/)
      .default('CN'),

    // Error tracking (ADR-0013). Read by src/instrument.ts before Nest starts; validated here.
    ...sentryEnv,

    // Media (Cloudinary signed direct uploads). All three or none; none disables uploads.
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
    /** Root folder; per-environment so staging and production assets never mix. */
    CLOUDINARY_FOLDER: z
      .string()
      .trim()
      .regex(/^([a-z0-9/_-]+)?$/, 'lower-case letters, digits, / _ - only')
      .optional()
      .transform((v) => v || undefined),
  })
  .superRefine((env, ctx) => {
    const razorpay = [env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET];
    if (razorpay.some(Boolean) && !razorpay.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_WEBHOOK_SECRET'],
        message: 'set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET together',
      });
    }
    if (env.RAZORPAY_KEY_ID) {
      for (const key of ['INVOICE_LEGAL_NAME', 'INVOICE_GSTIN', 'INVOICE_ADDRESS'] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when payments are enabled (GST invoices)',
          });
        }
      }
      if (env.APP_ENV === 'production' && !env.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_KEY_ID'],
          message: 'production must use a live key (rzp_live_...)',
        });
      }
    }
    const cloudinary = [
      env.CLOUDINARY_CLOUD_NAME,
      env.CLOUDINARY_API_KEY,
      env.CLOUDINARY_API_SECRET,
    ];
    if (cloudinary.some(Boolean) && !cloudinary.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLOUDINARY_API_SECRET'],
        message: 'set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET together',
      });
    }
    if (env.APP_ENV !== 'development') {
      for (const key of ['JWT_ACCESS_SECRET', 'OTP_HMAC_SECRET'] as const) {
        if (env[key].includes('dev-only')) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'uses the development placeholder; set a real secret',
          });
        }
      }
      if (env.JWT_ACCESS_SECRET === env.OTP_HMAC_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['OTP_HMAC_SECRET'],
          message: 'must differ from JWT_ACCESS_SECRET',
        });
      }
    }
    if (env.APP_ENV !== 'development' && env.CORS_ORIGINS.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'must list the allowed web origins outside development',
      });
    }
    if (env.CORS_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'wildcard origins are not allowed; list each origin',
      });
    }
  });

export type ApiEnv = z.output<typeof apiEnvSchema>;

/** Injection token for the validated environment: `@Inject(ENV) env: ApiEnv`. */
export const ENV = Symbol('API_ENV');

export function loadApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return parseEnv(apiEnvSchema, source, 'api');
}

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadApiEnv() }],
  exports: [ENV],
})
export class EnvModule {}
