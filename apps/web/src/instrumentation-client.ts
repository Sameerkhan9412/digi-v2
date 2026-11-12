/**
 * Browser error tracking (ADR-0013). NEXT_PUBLIC_* values are baked in at build time, so the
 * staging image reports to the staging environment. No session replay: buyers type contact
 * details into forms, and those must never be recorded.
 */
import { privateDataCollection, sampleRate, scrubErrorEvent } from '@digimart/shared';
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_APP_ENV ?? 'development',
    release: process.env.NEXT_PUBLIC_APP_VERSION,
    tracesSampleRate: sampleRate(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE, 0.05),
    dataCollection: privateDataCollection(),
    beforeSend: (event) => scrubErrorEvent(event),
    // Browser extensions and flaky networks are not our bugs.
    ignoreErrors: ['ResizeObserver loop', 'Load failed', 'Failed to fetch', 'NetworkError'],
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
