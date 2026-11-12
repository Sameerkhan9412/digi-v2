import { ERROR_CODES } from '@digimart/shared';
import { NextResponse } from 'next/server';
import type { z } from 'zod';

/**
 * Validates a BFF request body with the same shared Zod schema the API uses, so obviously
 * bad input never leaves the web server. Returns the parsed value or a 400 response.
 */
export function validateBody<S extends z.ZodType>(
  schema: S,
  body: unknown,
): { ok: true; data: z.output<S> } | { ok: false; response: NextResponse } {
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'Some fields are invalid.',
          details: result.error.issues.map((issue) => ({
            path: issue.path.map(String).join('.'),
            message: issue.message,
            code: issue.code,
          })),
        },
        requestId: 'web',
      },
      { status: 400 },
    ),
  };
}
