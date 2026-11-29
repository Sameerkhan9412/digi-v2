/**
 * Auth cookies set by the web app's own route handlers (backend-for-frontend, ADR-0004).
 * Both are httpOnly: tokens never reach browser JavaScript.
 */
export const ACCESS_COOKIE = 'dm_at';
export const REFRESH_COOKIE = 'dm_rt';

/** Refresh the access token this many seconds before it expires. */
export const ACCESS_REFRESH_LEEWAY_SECONDS = 30;

/** Pages that require a signed-in user (middleware redirects to /login). */
export const PROTECTED_PATHS = [
  /^\/seller(\/|$)/,
  /^\/buyer(\/|$)/,
  /^\/admin(\/|$)/,
  /^\/telecaller(\/|$)/,
  /^\/messages(\/|$)/,
  /^\/account(\/|$)/,
];
