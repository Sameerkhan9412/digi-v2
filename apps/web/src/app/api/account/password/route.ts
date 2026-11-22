import { ERROR_CODES, setPasswordSchema } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { serverApi } from '@/lib/api';
import { clientHeaders, passError, readJson, rejectCrossOrigin, unavailable } from '@/lib/auth/bff';
import { ACCESS_COOKIE } from '@/lib/auth/constants';
import { validateBody } from '@/lib/auth/validate';

export const dynamic = 'force-dynamic';

/** PUT /api/account/password { currentPassword?, newPassword } → API PUT /auth/password. */
export async function PUT(request: NextRequest) {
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
  const body = validateBody(setPasswordSchema, await readJson(request));
  if (!body.ok) return body.response;

  try {
    const { error, response } = await serverApi({
      token,
      headers: clientHeaders(request),
    }).PUT('/api/v1/auth/password', { body: body.data });
    if (error) return passError(error, response.status);
    return new NextResponse(null, { status: 204 });
  } catch {
    return unavailable();
  }
}
