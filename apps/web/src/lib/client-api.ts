'use client';

import { createApiClient } from '@digimart/api-client';

/**
 * Typed API client for client components. Requests go to our own origin
 * (`/api/bff/api/v1/...`), where the BFF proxy adds the httpOnly access token (ADR-0011).
 */
export const clientApi = createApiClient({ baseUrl: '/api/bff' });

export interface ApiErrorDetail {
  path: string;
  message: string;
}

/** An API error envelope as a throwable, so TanStack Query and forms can show `message`. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details: ApiErrorDetail[] = [],
  ) {
    super(message);
  }

  /** Field errors keyed by path, for forms. */
  fieldErrors(): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const detail of this.details) errors[detail.path] ??= detail.message;
    return errors;
  }
}

export interface Envelope<T> {
  data: T;
  meta?: unknown;
}

/**
 * Unwraps an openapi-fetch result to the whole envelope (`data` and `meta`, for paginated lists)
 * or throws ApiError.
 */
export async function unwrapEnvelope<T>(
  call: Promise<{ data?: Envelope<T>; error?: unknown; response: Response }>,
): Promise<Envelope<T>> {
  let result: Awaited<typeof call>;
  try {
    result = await call;
  } catch {
    throw new ApiError('NETWORK_ERROR', 'You appear to be offline. Please try again.', 0);
  }
  if (result.data !== undefined) return result.data;
  if (result.response.ok) return { data: undefined as T };
  const body = result.error as
    { error?: { code?: string; message?: string; details?: ApiErrorDetail[] } } | undefined;
  throw new ApiError(
    body?.error?.code ?? 'UNKNOWN_ERROR',
    body?.error?.message ?? 'Something went wrong. Please try again.',
    result.response.status,
    Array.isArray(body?.error?.details) ? body.error.details : [],
  );
}

/**
 * Unwraps an openapi-fetch result: returns `data.data` or throws ApiError.
 * `const quotes = await unwrap(clientApi.GET('/api/v1/buyer/quotations'))`.
 */
export async function unwrap<T>(
  call: Promise<{ data?: Envelope<T>; error?: unknown; response: Response }>,
): Promise<T> {
  return (await unwrapEnvelope(call)).data;
}

/** A fresh key per user action, so retries of that action are safe (API idempotency). */
export function idempotencyKey(): { 'idempotency-key': string } {
  return { 'idempotency-key': crypto.randomUUID() };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
