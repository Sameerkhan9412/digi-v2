import * as Sentry from '@sentry/nextjs';

/** Runs once when the Next.js server starts: fail fast on invalid configuration, start Sentry. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getServerEnv } = await import('./lib/env');
    getServerEnv();
    await import('./sentry.server');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge');
  }
}

/** Errors in server components, route handlers and middleware (no-op without a DSN). */
export const onRequestError = Sentry.captureRequestError;
