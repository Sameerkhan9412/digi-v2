/**
 * Only same-site relative paths are allowed as post-login destinations, which blocks
 * open-redirect attacks such as ?callbackUrl=https://evil.example or //evil.example.
 */
export function safeCallbackUrl(
  value: string | string[] | null | undefined,
  fallback = '/',
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || typeof raw !== 'string') return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback;
  if (/[\r\n\t]/.test(raw)) return fallback;
  if (raw.startsWith('/login') || raw.startsWith('/api/')) return fallback;
  return raw;
}
