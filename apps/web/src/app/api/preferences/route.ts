import { CURRENCIES, LOCALES } from '@digimart/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rejectCrossOrigin } from '@/lib/auth/bff';
import { readJson } from '@/lib/auth/bff';
import { validateBody } from '@/lib/auth/validate';
import { CURRENCY_COOKIE, LOCALE_COOKIE, PREFERENCE_MAX_AGE } from '@/i18n/config';

export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({ locale: z.enum(LOCALES).optional(), currency: z.enum(CURRENCIES).optional() })
  .refine((v) => v.locale || v.currency, 'Send a locale or a currency');

/** POST /api/preferences: remembers the visitor's language and display currency (ADR-0023). */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const body = validateBody(bodySchema, await readJson(request));
  if (!body.ok) return body.response;

  const response = NextResponse.json({ data: body.data });
  const options = {
    path: '/',
    maxAge: PREFERENCE_MAX_AGE,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
  };
  if (body.data.locale) response.cookies.set(LOCALE_COOKIE, body.data.locale, options);
  if (body.data.currency) response.cookies.set(CURRENCY_COOKIE, body.data.currency, options);
  return response;
}
