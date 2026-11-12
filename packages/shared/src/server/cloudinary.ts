import { createHash } from 'node:crypto';

/**
 * Cloudinary request signature (server-only: imported via `@digimart/shared/server` so the
 * secret-handling code never reaches browser bundles).
 *
 * Parameters are sorted alphabetically, joined as `key=value&key=value`, the API secret is
 * appended, and the SHA-1 hex digest is the signature. `file`, `api_key`, `resource_type`
 * and `cloud_name` are never part of the signed string.
 */
export function cloudinarySignature(
  params: Record<string, string | number | undefined>,
  apiSecret: string,
): string {
  const excluded = new Set(['file', 'api_key', 'resource_type', 'cloud_name', 'signature']);
  const toSign = Object.keys(params)
    .filter((key) => !excluded.has(key) && params[key] !== undefined && params[key] !== '')
    .sort()
    .map((key) => `${key}=${String(params[key])}`)
    .join('&');
  return createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
}

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** Deletes an asset (Upload API "destroy"). Resolves to Cloudinary's result string, e.g. "ok" or "not found". */
export async function cloudinaryDestroy(
  credentials: CloudinaryCredentials,
  publicId: string,
  resourceType: 'image' | 'raw' = 'image',
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinarySignature(
    { public_id: publicId, timestamp, invalidate: 'true' },
    credentials.apiSecret,
  );
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    invalidate: 'true',
    api_key: credentials.apiKey,
    signature,
  });
  const response = await fetchImpl(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/${resourceType}/destroy`,
    { method: 'POST', body, signal: AbortSignal.timeout(10_000) },
  );
  const json = (await response.json().catch(() => ({}))) as {
    result?: string;
    error?: { message?: string };
  };
  if (!response.ok)
    throw new Error(
      `Cloudinary destroy failed (${response.status}): ${json.error?.message ?? 'unknown'}`,
    );
  return json.result ?? 'unknown';
}
