'use client';

import { useEffect } from 'react';

/**
 * Counts a page view from the browser (a real client, once per page view). It goes through the
 * BFF so a signed-in viewer is known: the API dedupes per visitor and ignores the seller's own
 * views (ADR-0016). `path` is e.g. `/products/{id}/views`.
 */
export function ViewBeacon({ path }: { path: string }) {
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/bff/api/v1${path}`, {
      method: 'POST',
      keepalive: true,
      signal: controller.signal,
    }).catch(() => undefined);
    return () => controller.abort();
  }, [path]);
  return null;
}
