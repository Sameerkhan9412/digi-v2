import { z } from 'zod';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
/** Deployment environment, independent of NODE_ENV (staging runs with NODE_ENV=production). */
export const APP_ENVS = ['development', 'staging', 'production'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

export type NodeEnv = (typeof NODE_ENVS)[number];
export type AppEnv = (typeof APP_ENVS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];

export const nodeEnvSchema = z.enum(NODE_ENVS).default('development');
export const appEnvSchema = z.enum(APP_ENVS).default('development');
export const logLevelSchema = z.enum(LOG_LEVELS).default('info');

/** "true" / "false" / "1" / "0" / "yes" / "no" → boolean. */
export const booleanString = z.stringbool();

export const portSchema = z.coerce.number().int().min(1).max(65535);

/** "a, b ,c" → ["a", "b", "c"]. */
export const commaSeparatedList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

export const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  error: 'must be a postgresql:// URL',
});
export const redisUrl = z.url({
  protocol: /^rediss?$/,
  error: 'must be a redis:// or rediss:// URL',
});
export const httpUrl = z.url({ protocol: /^https?$/, error: 'must be an http(s):// URL' });

/** Optional Sentry settings shared by api and worker (ADR-0013). Empty DSN = Sentry off. */
export const sentryEnv = {
  SENTRY_DSN: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .pipe(httpUrl.optional()),
  /** Share of requests traced for performance (0–1). Errors are always sent. */
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
};
