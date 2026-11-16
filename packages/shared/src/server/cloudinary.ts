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

/** A Cloudinary answer that says the request itself is wrong (a bad link), not a passing fault. */
export class CloudinaryRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'CloudinaryRequestError';
  }
}

export interface CloudinaryUploaded {
  publicId: string;
  secureUrl: string;
  bytes: number;
}

/**
 * Asks Cloudinary to fetch an image from a public link and store it under `publicId` (Upload
 * API with `file` = the link). Cloudinary makes the request, so our servers never connect to
 * a seller-supplied address. A 4xx answer (not an image, not found, too large) throws
 * `CloudinaryRequestError`: do not retry it. Anything else is a passing fault: retry.
 * The public id is chosen by the caller, so repeating a call finds the same asset.
 */
export async function cloudinaryUploadFromUrl(
  credentials: CloudinaryCredentials,
  options: { url: string; publicId: string; maxBytes: number; formats: readonly string[] },
  fetchImpl: typeof fetch = fetch,
): Promise<CloudinaryUploaded> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signed = {
    allowed_formats: options.formats.join(','),
    overwrite: 'false',
    public_id: options.publicId,
    timestamp,
  };
  const body = new URLSearchParams({
    file: options.url,
    allowed_formats: signed.allowed_formats,
    overwrite: signed.overwrite,
    public_id: signed.public_id,
    timestamp: String(timestamp),
    api_key: credentials.apiKey,
    signature: cloudinarySignature(signed, credentials.apiSecret),
  });
  const response = await fetchImpl(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/upload`,
    { method: 'POST', body, signal: AbortSignal.timeout(30_000) },
  );
  const json = (await response.json().catch(() => ({}))) as {
    public_id?: string;
    secure_url?: string;
    bytes?: number;
    error?: { message?: string };
  };
  if (!response.ok) {
    const message = `Cloudinary upload failed (${response.status}): ${json.error?.message ?? 'unknown'}`;
    if (response.status >= 400 && response.status < 500 && response.status !== 429)
      throw new CloudinaryRequestError(message, response.status);
    throw new Error(message);
  }
  if (!json.public_id || !json.secure_url?.startsWith('https://res.cloudinary.com/'))
    throw new Error('Cloudinary upload returned an unexpected answer');
  if ((json.bytes ?? 0) > options.maxBytes)
    throw new CloudinaryRequestError(`The image is larger than ${options.maxBytes} bytes`, 413);
  return { publicId: json.public_id, secureUrl: json.secure_url, bytes: json.bytes ?? 0 };
}
