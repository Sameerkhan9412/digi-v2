import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type PageMeta } from '@digimart/shared';
import { AppException } from './errors/app.exception';

/** Deep pages are expensive and rarely useful; search refinement is the better UX. */
export const MAX_OFFSET = 2000;

export interface PageRequest {
  offset: number;
  limit: number;
  page: number;
}

export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): number {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { o?: unknown };
    if (
      typeof parsed.o === 'number' &&
      Number.isInteger(parsed.o) &&
      parsed.o >= 0 &&
      parsed.o <= MAX_OFFSET
    ) {
      return parsed.o;
    }
  } catch {
    // fall through
  }
  throw new AppException(
    ERROR_CODES.INVALID_CURSOR,
    'The pagination cursor is invalid or expired.',
    HttpStatus.BAD_REQUEST,
  );
}

/**
 * Resolves `?cursor=` (opaque, for infinite scroll) or `?page=` (numbered, for crawlable web
 * pages) into an offset. Cursor wins when both are sent (ADR-0008).
 */
export function resolvePage(query: { cursor?: string; page?: number; limit: number }): PageRequest {
  const limit = query.limit;
  let offset = 0;
  if (query.cursor) offset = decodeCursor(query.cursor);
  else if (query.page) offset = (query.page - 1) * limit;
  offset = Math.min(offset, MAX_OFFSET);
  return { offset, limit, page: Math.floor(offset / limit) + 1 };
}

export function pageMeta(total: number, request: PageRequest): PageMeta {
  const reachable = Math.min(total, MAX_OFFSET + request.limit);
  const nextOffset = request.offset + request.limit;
  return {
    limit: request.limit,
    total,
    page: request.page,
    pageCount: Math.max(1, Math.ceil(reachable / request.limit)),
    nextCursor: nextOffset < reachable ? encodeCursor(nextOffset) : null,
  };
}
