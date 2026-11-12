import { type NextRequest, NextResponse } from 'next/server';
import { serverApi } from '@/lib/api';
import { clearSessionCookies, clientHeaders, rejectCrossOrigin } from '@/lib/auth/bff';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/auth/constants';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/logout            → sign out this browser
 * POST /api/auth/logout?all=true   → sign out of all devices
 * Cookies are always cleared, even if the API is unreachable.
 */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const all = request.nextUrl.searchParams.get('all') === 'true';

  try {
    if (all && accessToken) {
      await serverApi({ token: accessToken, headers: clientHeaders(request) }).POST(
        '/api/v1/auth/logout-all',
      );
    } else if (refreshToken) {
      await serverApi({ headers: clientHeaders(request) }).POST('/api/v1/auth/logout', {
        body: { refreshToken },
      });
    }
  } catch {
    // Signing out locally still succeeds; the refresh token expires on its own.
  }

  const response = new NextResponse(null, { status: 204 });
  clearSessionCookies(response);
  return response;
}
