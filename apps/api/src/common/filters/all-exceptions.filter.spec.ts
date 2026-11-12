import { BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { Prisma } from '@prisma/client';
import { AppException } from '../errors/app.exception';
import { toErrorMapping } from './all-exceptions.filter';

describe('toErrorMapping', () => {
  it('keeps the code, message and details of an AppException', () => {
    const mapping = toErrorMapping(
      new AppException('PRODUCT_NOT_FOUND', 'Product not found.', HttpStatus.NOT_FOUND, [
        { id: 'x' },
      ]),
    );
    expect(mapping).toEqual({
      status: 404,
      body: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found.', details: [{ id: 'x' }] },
    });
  });

  it('marks unknown routes as ROUTE_NOT_FOUND', () => {
    const mapping = toErrorMapping(new NotFoundException('Cannot GET /api/v1/nope'));
    expect(mapping.status).toBe(404);
    expect(mapping.body.code).toBe(ERROR_CODES.ROUTE_NOT_FOUND);
  });

  it('turns array messages into details', () => {
    const mapping = toErrorMapping(
      new BadRequestException(['name is required', 'limit must be <= 50']),
    );
    expect(mapping.body).toEqual({
      code: ERROR_CODES.BAD_REQUEST,
      message: 'Request validation failed.',
      details: ['name is required', 'limit must be <= 50'],
    });
  });

  it('maps body-parser errors', () => {
    expect(toErrorMapping({ status: 413, type: 'entity.too.large' }).body.code).toBe(
      ERROR_CODES.PAYLOAD_TOO_LARGE,
    );
    expect(toErrorMapping({ status: 400, type: 'entity.parse.failed' }).body.code).toBe(
      ERROR_CODES.INVALID_JSON,
    );
  });

  it('never leaks internal error messages', () => {
    const mapping = toErrorMapping(new Error('connect ECONNREFUSED 10.0.0.5:5432'));
    expect(mapping).toEqual({
      status: 500,
      body: { code: ERROR_CODES.INTERNAL_ERROR, message: 'An unexpected error occurred.' },
    });
  });

  it('maps an unreachable database to a retryable 503', () => {
    const error = new Prisma.PrismaClientInitializationError(
      "Can't reach database server",
      '6.19.3',
    );
    expect(toErrorMapping(error)).toEqual({
      status: 503,
      body: { code: ERROR_CODES.SERVICE_UNAVAILABLE, message: expect.any(String) },
    });
  });
});
