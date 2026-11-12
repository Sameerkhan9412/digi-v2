/**
 * Error tracking (ADR-0013). Imported first by main.ts so Sentry can instrument HTTP, Express
 * and Prisma before they load. Without SENTRY_DSN this does nothing (local dev, tests, CI).
 */
import { loadDotEnv, privateDataCollection, sampleRate, scrubErrorEvent } from '@digimart/shared';
import * as Sentry from '@sentry/nestjs';

loadDotEnv();

const dsn = process.env.SENTRY_DSN?.trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? 'development',
    release: process.env.APP_VERSION,
    tracesSampleRate: sampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE),
    // Never attach IPs, cookies or bodies: buyers' contact details must not leave our servers.
    dataCollection: privateDataCollection(),
    initialScope: { tags: { service: 'api' } },
    beforeSend: (event) => scrubErrorEvent(event),
  });
}
