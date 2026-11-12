import { otpRequestSchema } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { serverApi } from '@/lib/api';
import { clientHeaders, passError, readJson, rejectCrossOrigin, unavailable } from '@/lib/auth/bff';
import { validateBody } from '@/lib/auth/validate';

export const dynamic = 'force-dynamic';

/** POST /api/auth/otp/request → API POST /auth/otp/request */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const body = validateBody(otpRequestSchema, await readJson(request));
  if (!body.ok) return body.response;

  try {
    const { data, error, response } = await serverApi({ headers: clientHeaders(request) }).POST(
      '/api/v1/auth/otp/request',
      { body: body.data },
    );
    if (error || !data) return passError(error, response.status);
    return NextResponse.json(data, { status: 202 });
  } catch {
    return unavailable();
  }
}
