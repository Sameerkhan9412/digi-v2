import { HttpStatus, Injectable, type PipeTransform } from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { type z } from 'zod';
import { AppException } from '../errors/app.exception';

export interface ValidationIssue {
  path: string;
  message: string;
  code: string;
}

/**
 * Validates and transforms a request part with a shared Zod schema.
 * Failure → 400 VALIDATION_FAILED with one `details` entry per invalid field.
 *
 *   @Body(new ZodValidationPipe(otpRequestSchema)) body: z.output<typeof otpRequestSchema>
 */
@Injectable()
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const details: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
      code: issue.code,
    }));
    throw new AppException(
      ERROR_CODES.VALIDATION_FAILED,
      'Some fields are invalid.',
      HttpStatus.BAD_REQUEST,
      details,
    );
  }
}
