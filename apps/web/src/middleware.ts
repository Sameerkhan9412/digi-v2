import { type NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  ACCESS_REFRESH_LEEWAY_SECONDS,
  PROTECTED_PATHS,
  REFRESH_COOKIE,
} from './lib/auth/constants';
import { decodeAccessToken, isFresh } from './lib/auth/jwt';
import { classifyHost, siteOrigin, sitePath } from './lib/sites/hosts';

/* ───────────── seller sites (ADR-0017) ───────────── */

interface Resolution {
  canonicalHost: string;
}

/** Per-instance memo in front of the API's Redis cache: one lookup per host per minute. */
const resolved = new Map<string, { value: Resolution | null; until: number }>();
const MEMO_MS = 60_000;

async function resolveSite(host: string): Promise<Resolution | null> {
  const hit = resolved.get(host);
  if (hit && hit.until > Date.now()) return hit.value;
  let value: Resolution | null = null;
  try {
    const response = await fetch(
      `${process.env.API_URL}/api/v1/sites/resolve?host=${encodeURIComponent(host)}`,
      { cache: 'no-store', signal: AbortSignal.timeout(3_000) },
    );
    if (response.ok) value = ((await response.json()) as { data: Resolution }).data;
    else if (response.status !== 404) return null; // API trouble: do not memoise
  } catch {
    return null;
  }
  if (resolved.size > 1000) resolved.clear();
  resolved.set(host, { value, until: Date.now() + MEMO_MS });
  return value;
}

/**
 * Any host other than the marketplace is a seller site: redirect to its canonical host (custom
 * domain, or the www/bare twin) and rewrite to /_sites/[host]/..., which renders its template.
 * Unknown hosts are rewritten too; the site layout shows a "no site here" page.
 */
async function routeSite(request: NextRequest, host: string): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const site = await resolveSite(host);
  if (site && site.canonicalHost !== host) {
    const origin = siteOrigin(
      site.canonicalHost,
      process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
    );
    return NextResponse.redirect(`${origin}${pathname}${search}`, 308);
  }
  return NextResponse.rewrite(new URL(`${sitePath(host, pathname)}${search}`, request.url));
}

/* ───────────── marketplace session ───────────── */

interface TokenPair {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

type RefreshOutcome =
  | { kind: 'refreshed'; tokens: TokenPair }
  /** Token rejected for good (expired, reused, blocked): clear cookies. */
  | { kind: 'signed-out' }
  /** Parallel request already rotated it, or the API is down: keep cookies, continue anonymously. */
  | { kind: 'skip' };

async function refresh(refreshToken: string, request: NextRequest): Promise<RefreshOutcome> {
  try {
    const response = await fetch(`${process.env.API_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(request.headers.get('user-agent')
          ? { 'user-agent': request.headers.get('user-agent') ?? '' }
          : {}),
        ...(request.headers.get('x-forwarded-for')
          ? { 'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '' }
          : {}),
      },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      const body = (await response.json()) as { data: TokenPair };
      return { kind: 'refreshed', tokens: body.data };
    }
    const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
    if (body?.error?.code === 'REFRESH_TOKEN_ALREADY_ROTATED') return { kind: 'skip' };
    if (response.status === 401 || response.status === 403) return { kind: 'signed-out' };
    return { kind: 'skip' };
  } catch {
    return { kind: 'skip' };
  }
}

const cookieBase = () => ({
  httpOnly: true,
  secure: (process.env.NEXT_PUBLIC_SITE_URL ?? '').startsWith('https://'),
  sameSite: 'lax' as const,
  path: '/',
});

function loginRedirect(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  url.searchParams.set('callbackUrl', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(url);
}

/**
 * 1. Keeps the session alive: refreshes an expired or expiring access token with the refresh
 *    cookie and hands the new token to server components in this same request.
 * 2. Protects /seller, /buyer, /admin, /messages and /account (UX only: the API enforces roles).
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const hostKind = classifyHost(request.headers.get('host'), {
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
    rootDomain: process.env.SITES_ROOT_DOMAIN ?? 'localhost',
  });
  if (hostKind.kind === 'site') return routeSite(request, hostKind.host);
  // The site tree is internal: never reachable on the marketplace host.
  if (pathname === '/_sites' || pathname.startsWith('/_sites/')) {
    return NextResponse.rewrite(new URL('/_not-found', request.url));
  }
  // Public files and auth/health endpoints need no session work on the marketplace host.
  if (
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/health') ||
    /\.(?:txt|xml)$/.test(pathname)
  ) {
    return NextResponse.next();
  }
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  let claims = accessToken ? decodeAccessToken(accessToken) : null;
  let outcome: RefreshOutcome | null = null;

  if (!isFresh(claims, ACCESS_REFRESH_LEEWAY_SECONDS) && refreshToken) {
    outcome = await refresh(refreshToken, request);
    if (outcome.kind === 'refreshed') {
      claims = decodeAccessToken(outcome.tokens.accessToken);
      // Visible to server components rendering this request.
      request.cookies.set(ACCESS_COOKIE, outcome.tokens.accessToken);
      request.cookies.set(REFRESH_COOKIE, outcome.tokens.refreshToken);
    } else {
      claims = isFresh(claims, 0) ? claims : null;
      if (outcome.kind === 'signed-out') {
        request.cookies.delete(ACCESS_COOKIE);
        request.cookies.delete(REFRESH_COOKIE);
      }
    }
  } else if (!isFresh(claims, 0)) {
    claims = null;
  }

  let response: NextResponse;
  const needsAuth = PROTECTED_PATHS.some((pattern) => pattern.test(pathname));

  if (needsAuth && !claims) {
    response = loginRedirect(request);
  } else if (
    claims &&
    pathname.startsWith('/admin') &&
    claims.role !== 'ADMIN' &&
    // CRM team members are not admins; the API checks their CRM role on every call.
    !(pathname === '/admin/telecrm' || pathname.startsWith('/admin/telecrm/'))
  ) {
    response = NextResponse.redirect(new URL('/', request.url));
  } else if (
    claims &&
    pathname.startsWith('/seller') &&
    !pathname.startsWith('/seller/onboarding') &&
    !claims.companyId
  ) {
    // "Start Selling": signed-in users without a company go to onboarding.
    response = NextResponse.redirect(new URL('/seller/onboarding', request.url));
  } else {
    response = NextResponse.next({ request: { headers: request.headers } });
  }

  if (outcome?.kind === 'refreshed') {
    const { tokens } = outcome;
    response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
      ...cookieBase(),
      expires: new Date(tokens.accessTokenExpiresAt),
    });
    response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
      ...cookieBase(),
      expires: new Date(tokens.refreshTokenExpiresAt),
    });
  } else if (outcome?.kind === 'signed-out') {
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
  }
  return response;
}

export const config = {
  // Everything but build assets and images: seller sites need every path (robots.txt,
  // sitemap.xml and /api/* included) so nothing of the marketplace leaks onto their hosts.
  matcher: ['/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)'],
};
