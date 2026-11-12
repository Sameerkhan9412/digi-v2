import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { signUploadSchema, type UploadSignature, uploadSignatureSchema } from '@digimart/shared';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { MediaService } from './media.service';

@ApiTags('media')
@ApiBearerAuth('accessToken')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('sign')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'signUpload',
    summary: 'Get a Cloudinary upload signature',
    description:
      'Upload the file directly to `uploadUrl` (multipart: file, api_key, timestamp, folder, allowed_formats, signature), then send the returned secure_url and public_id to the API with your product, profile or message. Max 5 MB; JPG/PNG/WebP (PDF too for attachments). Product and company images require a company.',
  })
  @ApiZodBody('SignUploadInput', signUploadSchema)
  @ApiOkEnvelope({ name: 'UploadSignature', schema: uploadSignatureSchema })
  @ApiErrorResponses(
    { status: 403, description: 'COMPANY_REQUIRED' },
    { status: 503, description: 'MEDIA_UNAVAILABLE' },
  )
  sign(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(signUploadSchema)) body: z.output<typeof signUploadSchema>,
  ): UploadSignature {
    return this.media.sign(user, body.purpose);
  }

  @Delete(':publicId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'deleteMedia',
    summary: 'Delete one of my uploads',
    description:
      'URL-encode the public id (it contains slashes). Deletion happens in the background.',
  })
  @ApiNoContentResponse({ description: 'Deletion queued' })
  @ApiErrorResponses({ status: 403, description: 'MEDIA_FORBIDDEN' })
  async remove(@CurrentUser() user: AuthUser, @Param('publicId') publicId: string): Promise<void> {
    await this.media.remove(user, publicId);
  }
}
