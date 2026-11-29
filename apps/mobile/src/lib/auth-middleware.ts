import type { ApiClient } from '@digimart/api-client';

type Middleware = Parameters<ApiClient['use']>[0];

export interface AuthMiddlewareDeps {
  accessToken: () => string | null;
  /** Rotates the tokens; true when a new access token is available. */
  refresh: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
}

/**
 * Adds the bearer token and retries once after a 401 with a refreshed token.
 *
 * openapi-fetch treats any value returned from a hook as a replacement and only accepts a
 * `Request` / `Response` created by the global classes. On a phone `fetch` is Expo's native
 * implementation, whose responses are not instances of the global `Response`, so a hook must
 * return nothing unless it really replaces the response (and then returns a real `Response`).
 */
export function createAuthMiddleware(deps: AuthMiddlewareDeps): Middleware {
  const doFetch = deps.fetchImpl ?? fetch;
  const clones = new Map<string, Request>();

  return {
    onRequest({ request, id }) {
      const token = deps.accessToken();
      if (token) request.headers.set('authorization', `Bearer ${token}`);
      clones.set(id, request.clone());
      // Modified in place: returning nothing keeps the same request.
    },
    async onResponse({ response, id }) {
      const original = clones.get(id);
      clones.delete(id);
      if (response.status !== 401 || !original || !deps.accessToken()) return undefined;
      if (!(await deps.refresh())) return undefined;
      original.headers.set('authorization', `Bearer ${deps.accessToken()}`);
      const retried = await doFetch(original);
      // Re-wrap so openapi-fetch gets an instance of the global Response class.
      return new Response(await retried.text(), {
        status: retried.status,
        statusText: retried.statusText,
        headers: retried.headers,
      });
    },
    onError({ id }) {
      // Drop the clone kept for a retry; the error itself is left to propagate.
      clones.delete(id);
      return undefined;
    },
  };
}
