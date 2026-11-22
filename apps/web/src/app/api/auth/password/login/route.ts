import { passwordLoginSchema } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { serverApi } from '@/lib/api';
import {
  clientHeaders,
  deviceNameFor,
  passError,
  readJson,
  rejectCrossOrigin,
  setSessionCookies,
  unavailable,
} from '@/lib/auth/bff';
import { validateBody } from '@/lib/auth/validate';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/password/login → API POST /auth/password/login.
 * Tokens go into httpOnly cookies; the browser only receives the user profile.
 */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const body = validateBody(passwordLoginSchema, await readJson(request));
  if (!body.ok) return body.response;

  try {
    const { data, error, response } = await serverApi({ headers: clientHeaders(request) }).POST(
      '/api/v1/auth/password/login',
      {
        body: {
          email: body.data.email,
          password: body.data.password,
          platform: 'WEB',
          deviceName: deviceNameFor(request),
        },
      },
    );
    if (error || !data) return passError(error, response.status);

    const { user, isNewUser } = data.data;
    const result = NextResponse.json({ data: { user, isNewUser }, meta: {} });
    setSessionCookies(result, data.data);
    return result;
  } catch {
    return unavailable();
  }
}
