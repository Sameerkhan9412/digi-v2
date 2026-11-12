import type { ErrorCode } from './error-codes';

export type ApiMeta = Record<string, unknown>;

/** Every successful API response: `{ data, meta }`. */
export interface ApiSuccess<T, M extends ApiMeta = ApiMeta> {
  data: T;
  meta: M;
}

/** Cursor pagination meta for list endpoints (infinite scroll on Android). */
export interface CursorPageMeta extends ApiMeta {
  nextCursor: string | null;
  limit: number;
}

export interface ApiErrorBody {
  /** One of ERROR_CODES, or a module-specific code such as PRODUCT_NOT_FOUND. */
  code: ErrorCode | (string & {});
  message: string;
  details?: unknown[];
}

/** Every error response: `{ error: { code, message, details }, requestId }`. */
export interface ApiErrorResponse {
  error: ApiErrorBody;
  requestId: string;
}

export function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = value.error;
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error;
}
