import { createCompanySchema, ERROR_CODES } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { serverApi } from '@/lib/api';
import {
  clientHeaders,
  cookieOptions,
  passError,
  readJson,
  rejectCrossOrigin,
  unavailable,
} from '@/lib/auth/bff';
import { ACCESS_COOKIE } from '@/lib/auth/constants';
import { validateBody } from '@/lib/auth/validate';

export const dynamic = 'force-dynamic';

/**
 * POST /api/seller/onboard → API POST /seller/company. The API answers with a new access token
 * carrying the SELLER role and company id; it is stored in the httpOnly cookie here (never
 * exposed to browser JavaScript), so seller pages work on the very next request.
 */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      {
        error: { code: ERROR_CODES.UNAUTHENTICATED, message: 'Sign in to start selling.' },
        requestId: 'web',
      },
      { status: 401 },
    );
  }
  const body = validateBody(createCompanySchema, await readJson(request));
  if (!body.ok) return body.response;

  try {
    const { data, error, response } = await serverApi({
      token,
      headers: clientHeaders(request),
    }).POST('/api/v1/seller/company', { body: body.data });
    if (error || !data) return passError(error, response.status);
    const result = NextResponse.json({ data: { company: data.data.company } }, { status: 201 });
    result.cookies.set(
      ACCESS_COOKIE,
      data.data.accessToken,
      cookieOptions(data.data.accessTokenExpiresAt),
    );
    return result;
  } catch {
    return unavailable();
  }
}
