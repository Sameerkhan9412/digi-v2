import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ErrorBodyDto {
  @ApiProperty({
    description: 'Stable machine-readable code. Clients switch on this, never on `message`.',
    example: 'PRODUCT_NOT_FOUND',
  })
  code!: string;

  @ApiProperty({ description: 'Human-readable English message.', example: 'Product not found.' })
  message!: string;

  @ApiPropertyOptional({
    description: 'Extra context, e.g. one entry per invalid field.',
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  details?: Record<string, unknown>[];
}

export class ErrorResponseDto {
  @ApiProperty({ type: ErrorBodyDto })
  error!: ErrorBodyDto;

  @ApiProperty({
    description: 'Echoed in the x-request-id header. Quote it when reporting problems.',
    example: '6f1c1a5e-3a5b-4a43-9d6f-6a4ad1f0c8b1',
  })
  requestId!: string;
}
