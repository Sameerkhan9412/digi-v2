import type { Schemas } from '@digimart/api-client';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { serverApi } from '../api';
import { ACCESS_COOKIE } from './constants';

export type CurrentUser = Schemas['Me'];

export async function getAccessToken(): Promise<string | null> {
  return (await cookies()).get(ACCESS_COOKIE)?.value ?? null;
}

/**
 * The signed-in user, fetched from the API once per request (React cache).
 * Middleware has already refreshed an expiring token, so a 401 here means signed out.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = await getAccessToken();
  if (!token) return null;
  try {
    const { data } = await serverApi({ token, cache: 'no-store' }).GET('/api/v1/auth/me');
    return data?.data ?? null;
  } catch {
    return null;
  }
});
