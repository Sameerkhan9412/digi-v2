import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ErrorResponseDto } from './error-response.dto';

export { ApiOkEnvelope } from '../zod/zod-openapi';

/** Documents error responses using the shared error envelope. */
export function ApiErrorResponses(...responses: { status: number; description: string }[]) {
  return applyDecorators(
    ...responses.map(({ status, description }) =>
      ApiResponse({ status, description, type: ErrorResponseDto }),
    ),
  );
}
