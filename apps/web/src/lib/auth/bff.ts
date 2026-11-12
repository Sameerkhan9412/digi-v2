import type { Schemas } from '@digimart/api-client';
import { ERROR_CODES } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { getServerEnv } from '../env';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './constants';
import { describeUserAgent } from './user-agent';

type TokenPair = Schemas['TokenPair'];

/** Cookie attributes from ADR-0004: httpOnly, Secure (on https), SameSite=Lax. */
export function cookieOptions(expiresAt: string) {
  return {
    httpOnly: true,
    secure: getServerEnv().NEXT_PUBLIC_SITE_URL.startsWith('https://'),
    sameSite: 'lax' as const,
    path: '/',
    expires: new Date(expiresAt),
  };
}

export function setSessionCookies(response: NextResponse, tokens: TokenPair): void {
  response.cookies.set(
    ACCESS_COOKIE,
    tokens.accessToken,
    cookieOptions(tokens.accessTokenExpiresAt),
  );
  response.cookies.set(
    REFRESH_COOKIE,
    tokens.refreshToken,
    cookieOptions(tokens.refreshTokenExpiresAt),
  );
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.delete(ACCESS_COOKIE);
  response.cookies.delete(REFRESH_COOKIE);
}

/**
 * CSRF defence on top of SameSite=Lax: mutating BFF routes only accept requests whose
 * Origin is this site.
 */
export function rejectCrossOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get('origin');
  const allowed = new Set([
    request.nextUrl.origin,
    new URL(getServerEnv().NEXT_PUBLIC_SITE_URL).origin,
  ]);
  if (origin && allowed.has(origin)) return null;
  return NextResponse.json(
    {
      error: { code: ERROR_CODES.FORBIDDEN, message: 'Cross-site request blocked.' },
      requestId: 'web',
    },
    { status: 403 },
  );
}

/** Headers forwarded to the API so it can rate-limit and log the real client. */
export function clientHeaders(request: NextRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) headers['x-forwarded-for'] = forwardedFor;
  const userAgent = request.headers.get('user-agent');
  if (userAgent) headers['user-agent'] = userAgent;
  const requestId = request.headers.get('x-request-id');
  if (requestId) headers['x-request-id'] = requestId;
  return headers;
}

export function deviceNameFor(request: NextRequest): string {
  return describeUserAgent(request.headers.get('user-agent'));
}

export async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

/** Mirrors an API error envelope (status + body) back to the browser. */
export function passError(error: unknown, status: number): NextResponse {
  if (error && typeof error === 'object' && 'error' in error) {
    return NextResponse.json(error, { status });
  }
  return NextResponse.json(
    {
      error: {
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'The service is unavailable. Please try again.',
      },
      requestId: 'web',
    },
    { status: status >= 400 ? status : 503 },
  );
}

export function unavailable(): NextResponse {
  return passError(null, 503);
}
