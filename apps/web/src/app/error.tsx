'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // No-op unless NEXT_PUBLIC_SENTRY_DSN was set at build time. The digest matches server logs.
    Sentry.captureException(error, { tags: error.digest ? { digest: error.digest } : undefined });
  }, [error]);

  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-6 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-muted">
        Please try again. If the problem continues, contact support
        {error.digest ? ` and quote reference ${error.digest}` : ''}.
      </p>
      <button
        type="button"
        onClick={reset}
        className="rounded-control bg-brand-strong px-5 py-2.5 font-medium text-white shadow-neu-raised-sm transition-shadow duration-200 ease-neu hover:shadow-neu-raised active:shadow-neu-inset"
      >
        Try again
      </button>
    </main>
  );
}
