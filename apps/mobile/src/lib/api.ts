import { createApiClient } from '@digimart/api-client';
import { API_URL } from './config';
import { currentSession, saveSession } from './session';

export const api = createApiClient({ baseUrl: API_URL });

/** Set by the auth provider so a failed refresh signs the user out. */
let onSignedOut: () => void = () => undefined;
export function setSignedOutHandler(handler: () => void): void {
  onSignedOut = handler;
}

let refreshing: Promise<boolean> | null = null;

/** Rotates the refresh token once even when several requests fail at the same time. */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const session = currentSession();
    if (!session) return false;
    try {
      const response = await fetch(`${API_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!response.ok) throw new Error('refresh failed');
      const body = (await response.json()) as {
        data: { accessToken: string; refreshToken: string };
      };
      await saveSession({
        accessToken: body.data.accessToken,
        refreshToken: body.data.refreshToken,
      });
      return true;
    } catch {
      await saveSession(null);
      onSignedOut();
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

const clones = new Map<string, Request>();

api.use({
  onRequest({ request, id }) {
    const session = currentSession();
    if (session) request.headers.set('authorization', `Bearer ${session.accessToken}`);
    clones.set(id, request.clone());
    return request;
  },
  async onResponse({ response, id }) {
    const original = clones.get(id);
    clones.delete(id);
    if (response.status !== 401 || !original || !currentSession()) return response;
    if (!(await refresh())) return response;
    original.headers.set('authorization', `Bearer ${currentSession()!.accessToken}`);
    return fetch(original);
  },
});

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
  }
}

interface Result<T> {
  data?: { data: T; meta?: unknown } | undefined;
  error?: unknown;
  response: Response;
}

/** Returns the `data` payload or throws an ApiError carrying the stable error code. */
export function unwrap<T>(result: Result<T>): T {
  if (result.data) return result.data.data;
  const body = (result.error ?? {}) as {
    error?: { code?: string; message?: string };
    code?: string;
    message?: string;
  };
  const code = body.error?.code ?? body.code ?? 'UNKNOWN';
  const message = body.error?.message ?? body.message ?? 'Something went wrong. Please try again.';
  throw new ApiError(message, code, result.response.status);
}

/** Like unwrap, but also returns the cursor-page `meta`. */
export function unwrapPage<T>(result: Result<T>): {
  items: T;
  nextCursor: string | null;
  total: number | null;
} {
  const items = unwrap(result);
  const meta = (result.data?.meta ?? {}) as { nextCursor?: string | null; total?: number | null };
  return { items, nextCursor: meta.nextCursor ?? null, total: meta.total ?? null };
}
