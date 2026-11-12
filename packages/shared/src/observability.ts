/**
 * Observability helpers shared by api, worker and web (ADR-0013). No SDK imports here: the
 * functions work on plain event shapes so every app can use them with its own Sentry SDK.
 */

/** Headers that may carry credentials or personal data; never sent to error tracking. */
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'idempotency-key',
  'x-forwarded-for',
  'x-real-ip',
]);

interface ScrubbableEvent {
  request?: {
    headers?: Record<string, string>;
    cookies?: unknown;
    data?: unknown;
    query_string?: unknown;
  };
  user?: { ip_address?: string | null; [key: string]: unknown };
}

/**
 * Removes credentials and request bodies from an error event before it leaves the server:
 * tokens, cookies, OTP codes and contact details must never reach a third party.
 */
export function scrubErrorEvent<E extends ScrubbableEvent>(event: E): E {
  const request = event.request;
  if (request) {
    delete request.cookies;
    delete request.data;
    delete request.query_string;
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (SENSITIVE_HEADERS.has(name.toLowerCase())) delete request.headers[name];
      }
    }
  }
  if (event.user) delete event.user.ip_address;
  return event;
}

/** Sample rate from an env string, clamped to 0–1 (bad values fall back). */
export function sampleRate(value: string | undefined, fallback = 0.1): number {
  const rate = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(rate)
    ? Math.min(1, Math.max(0, rate))
    : fallback;
}

/**
 * Sentry `dataCollection` for every app: no user info, cookies, bodies or query strings, and
 * no credential headers. Matches the Sentry 11 `DataCollection` shape (a fresh object per call).
 */
export function privateDataCollection() {
  return {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { deny: [...SENSITIVE_HEADERS] }, response: false },
    httpBodies: [] as never[],
    urlQueryParams: false,
  };
}
