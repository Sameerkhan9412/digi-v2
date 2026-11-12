import createClient, { type ClientOptions } from 'openapi-fetch';
import type { components, operations, paths } from './schema';

export type { components, operations, paths };

/** All schemas from the OpenAPI spec, e.g. `Schemas['HealthDto']`. */
export type Schemas = components['schemas'];

export type ApiClient = ReturnType<typeof createClient<paths>>;

/**
 * Create a typed client for the Digimart 360 API.
 *
 * ```ts
 * const api = createApiClient({ baseUrl: 'http://localhost:4000' });
 * const { data, error } = await api.GET('/health');
 * ```
 *
 * Paths include the version prefix (`/api/v1/...`), so `baseUrl` is the API origin only.
 */
export function createApiClient(options: ClientOptions = {}): ApiClient {
  return createClient<paths>(options);
}
