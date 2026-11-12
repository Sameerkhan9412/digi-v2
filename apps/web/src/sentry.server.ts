/** Server-side Sentry for the Next.js Node runtime (ADR-0013). Loaded by instrumentation.ts. */
import { privateDataCollection, sampleRate, scrubErrorEvent } from '@digimart/shared';
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.SENTRY_DSN?.trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? 'development',
    release: process.env.APP_VERSION,
    tracesSampleRate: sampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE),
    dataCollection: privateDataCollection(),
    initialScope: { tags: { service: 'web' } },
    beforeSend: (event) => scrubErrorEvent(event),
  });
}
