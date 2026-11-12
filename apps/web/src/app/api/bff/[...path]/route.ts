import { ERROR_CODES } from '@digimart/shared';
import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { clientHeaders, rejectCrossOrigin } from '@/lib/auth/bff';
import { ACCESS_COOKIE } from '@/lib/auth/constants';
import { adminRevalidationTags, resolveProxyPath } from '@/lib/auth/proxy-rules';
import { getServerEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** JSON bodies only; uploads go straight to Cloudinary. */
const MAX_BODY_BYTES = 64 * 1024;
/** content-disposition: invoice PDFs download with their file name. */
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'content-disposition',
  'idempotent-replayed',
  'x-request-id',
];

type Context = { params: Promise<{ path: string[] }> };

function failure(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message }, requestId: 'web' }, { status });
}

/**
 * Authenticated pass-through for client components (ADR-0011): the browser calls
 * `/api/bff/api/v1/...` on our own origin; this handler adds the access token from the
 * httpOnly cookie (refreshed by middleware) and forwards to the API. Tokens never reach
 * browser JavaScript.
 */
async function proxy(request: NextRequest, { params }: Context): Promise<NextResponse> {
  const method = request.method.toUpperCase();
  if (method !== 'GET') {
    const blocked = rejectCrossOrigin(request);
    if (blocked) return blocked;
  }
  const path = resolveProxyPath((await params).path, method);
  if (!path) return failure(ERROR_CODES.NOT_FOUND, 'Not found.', 404);

  let body: string | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return failure(ERROR_CODES.PAYLOAD_TOO_LARGE, 'The request is too large.', 413);
    }
  }

  const headers: Record<string, string> = { accept: 'application/json', ...clientHeaders(request) };
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const idempotencyKey = request.headers.get('idempotency-key');
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey.slice(0, 100);

  let upstream: Response;
  try {
    upstream = await fetch(`${getServerEnv().API_URL}${path}${request.nextUrl.search}`, {
      method,
      headers,
      body: body || undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return failure(
      ERROR_CODES.SERVICE_UNAVAILABLE,
      'The service is unavailable. Please try again.',
      503,
    );
  }

  const responseHeaders = new Headers({ 'cache-control': 'no-store' });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  // Admin edits show on public pages at once instead of after their cache lifetime (ADR-0012).
  if (method !== 'GET' && upstream.ok) {
    for (const tag of adminRevalidationTags(path.slice('/api/v1/'.length))) revalidateTag(tag);
  }

  const payload = upstream.status === 204 ? null : await upstream.arrayBuffer();
  return new NextResponse(payload, { status: upstream.status, headers: responseHeaders });
}

export { proxy as DELETE, proxy as GET, proxy as PATCH, proxy as POST, proxy as PUT };
