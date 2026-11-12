import { ERROR_CODES, updateMeSchema } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { serverApi } from '@/lib/api';
import { clientHeaders, passError, readJson, rejectCrossOrigin, unavailable } from '@/lib/auth/bff';
import { ACCESS_COOKIE } from '@/lib/auth/constants';
import { validateBody } from '@/lib/auth/validate';

export const dynamic = 'force-dynamic';

/** PATCH /api/account/profile { name, phone } → API PATCH /users/me. Middleware keeps the token fresh. */
export async function PATCH(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      {
        error: { code: ERROR_CODES.UNAUTHENTICATED, message: 'Sign in to continue.' },
        requestId: 'web',
      },
      { status: 401 },
    );
  }
  const body = validateBody(updateMeSchema, await readJson(request));
  if (!body.ok) return body.response;

  try {
    const { data, error, response } = await serverApi({
      token,
      headers: clientHeaders(request),
    }).PATCH('/api/v1/users/me', { body: body.data });
    if (error || !data) return passError(error, response.status);
    return NextResponse.json(data);
  } catch {
    return unavailable();
  }
}
