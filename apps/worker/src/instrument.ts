/**
 * Error tracking (ADR-0013). Imported first by main.ts. Without SENTRY_DSN this does nothing.
 */
import { loadDotEnv, privateDataCollection, sampleRate, scrubErrorEvent } from '@digimart/shared';
import * as Sentry from '@sentry/node';

loadDotEnv();

const dsn = process.env.SENTRY_DSN?.trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? 'development',
    release: process.env.APP_VERSION,
    // Jobs are not HTTP requests; keep tracing off unless explicitly enabled.
    tracesSampleRate: sampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE, 0),
    dataCollection: privateDataCollection(),
    initialScope: { tags: { service: 'worker' } },
    beforeSend: (event) => scrubErrorEvent(event),
  });
}
