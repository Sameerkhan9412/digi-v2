/** Liveness probe for the web container (does not call the API). */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({
    data: { status: 'ok', service: 'web', version: process.env.APP_VERSION ?? 'dev' },
    meta: {},
  });
}
