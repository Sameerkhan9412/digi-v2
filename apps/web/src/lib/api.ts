import { createApiClient, type Schemas } from '@digimart/api-client';
import { getServerEnv } from './env';

interface ServerApiOptions {
  /** Access token to forward as `Authorization: Bearer`. */
  token?: string | null;
  /** Next.js data cache options for GET requests (public data only). */
  next?: { revalidate?: number | false; tags?: string[] };
  cache?: RequestCache;
  /** Extra headers, e.g. forwarded client IP and user agent. */
  headers?: Record<string, string>;
}

/**
 * Typed API client for server components and route handlers (server-side rendering for SEO).
 * openapi-fetch builds a Request; the custom fetch re-applies Next's cache options to it.
 */
export function serverApi({ token, next, cache, headers }: ServerApiOptions = {}) {
  return createApiClient({
    baseUrl: getServerEnv().API_URL,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    fetch: (request: Request) =>
      fetch(request, {
        ...(next ? { next } : {}),
        ...(cache ? { cache } : {}),
        signal: AbortSignal.timeout(8_000),
      }),
  });
}

export type ApiStatus =
  { reachable: true; health: Schemas['HealthDto'] } | { reachable: false; reason: string };

export async function getApiStatus(): Promise<ApiStatus> {
  try {
    const { data, error } = await serverApi({ cache: 'no-store' }).GET('/health');
    if (data) return { reachable: true, health: data.data };
    return { reachable: false, reason: error ? 'API returned an error' : 'Empty response' };
  } catch {
    return { reachable: false, reason: 'API is not reachable' };
  }
}

export type CategoryTree = Schemas['CategoryTree'];

/** Category tree for the navigation. Cached 5 minutes; empty when the API is down (the header still renders). */
export async function getCategoryTree(): Promise<CategoryTree> {
  try {
    const { data } = await serverApi({ next: { revalidate: 300, tags: ['categories'] } }).GET(
      '/api/v1/categories',
    );
    return data?.data ?? [];
  } catch {
    return [];
  }
}
