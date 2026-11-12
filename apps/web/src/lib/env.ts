import { appEnvSchema, httpUrl, parseEnv } from '@digimart/shared';
import { z } from 'zod';

export const webServerEnvSchema = z.object({
  APP_ENV: appEnvSchema,
  /** Server-side API origin (internal network address in containers). */
  API_URL: httpUrl,
  NEXT_PUBLIC_SITE_URL: httpUrl,
  NEXT_PUBLIC_API_URL: httpUrl,
  /** Seller sites live on <subdomain>.<SITES_ROOT_DOMAIN> (ADR-0017); localhost in development. */
  SITES_ROOT_DOMAIN: z.string().trim().toLowerCase().min(1).default('localhost'),
  /** Google Identity Services client id. Read at runtime and passed to the login page. */
  NEXT_PUBLIC_GOOGLE_CLIENT_ID: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null)),
  /** Server-side Sentry DSN (ADR-0013); empty = off. The browser uses NEXT_PUBLIC_SENTRY_DSN. */
  SENTRY_DSN: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .pipe(httpUrl.optional()),
});

export type WebServerEnv = z.output<typeof webServerEnvSchema>;

let cached: WebServerEnv | undefined;

/** Validated server environment. Server components, route handlers and middleware only. */
export function getServerEnv(): WebServerEnv {
  cached ??= parseEnv(webServerEnvSchema, process.env, 'web');
  return cached;
}
