import { HttpException, HttpStatus } from '@nestjs/common';
import { type ErrorCode } from '@digimart/shared';

/**
 * Throw this from services for every expected failure. The global filter turns it into
 * `{ error: { code, message, details }, requestId }` with the given HTTP status.
 *
 * `code` must be a stable string clients can translate, e.g. PRODUCT_NOT_FOUND.
 */
export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode | (string & {}),
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: unknown[],
  ) {
    super({ code, message, details }, status);
  }
}
