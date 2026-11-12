import type { AccessTokenClaims } from '@digimart/shared';

/**
 * Decodes (does NOT verify) an access token's payload. Used only for UX decisions in the
 * web app (expiry, which menu to show). The API verifies every token it receives.
 * Edge-runtime safe (no Node APIs).
 */
export function decodeAccessToken(token: string): (AccessTokenClaims & { exp: number }) | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as Partial<AccessTokenClaims>;
    if (
      typeof claims.sub !== 'string' ||
      typeof claims.exp !== 'number' ||
      typeof claims.role !== 'string'
    ) {
      return null;
    }
    return claims as AccessTokenClaims & { exp: number };
  } catch {
    return null;
  }
}

export function isFresh(claims: { exp: number } | null, leewaySeconds: number): boolean {
  return claims !== null && claims.exp * 1000 > Date.now() + leewaySeconds * 1000;
}
