import { createReviewSchema, ERROR_CODES } from '@digimart/shared';
import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { serverApi } from '@/lib/api';
import { clientHeaders, passError, readJson, rejectCrossOrigin, unavailable } from '@/lib/auth/bff';
import { ACCESS_COOKIE } from '@/lib/auth/constants';
import { validateBody } from '@/lib/auth/validate';

export const dynamic = 'force-dynamic';

const bodySchema = createReviewSchema.extend({
  productId: z.string().min(1).max(40),
  slug: z.string().min(1).max(200),
});

/** POST /api/reviews → API POST /products/:id/reviews, then refreshes the cached product page. */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      {
        error: { code: ERROR_CODES.UNAUTHENTICATED, message: 'Sign in to write a review.' },
        requestId: 'web',
      },
      { status: 401 },
    );
  }
  const body = validateBody(bodySchema, await readJson(request));
  if (!body.ok) return body.response;
  const { productId, slug, ...review } = body.data;

  try {
    const { data, error, response } = await serverApi({
      token,
      headers: clientHeaders(request),
    }).POST('/api/v1/products/{id}/reviews', {
      params: { path: { id: productId } },
      body: review,
    });
    if (error || !data) return passError(error, response.status);
    revalidateTag(`product:${slug}`);
    return NextResponse.json(data, { status: 201 });
  } catch {
    return unavailable();
  }
}
