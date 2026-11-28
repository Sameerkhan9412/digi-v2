import { Body, Controller, Delete, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  type Me,
  meSchema,
  registerDeviceSchema,
  removeDeviceSchema,
  updateMeSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { toMe, UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth('accessToken')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Patch('me')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'updateMe',
    summary: 'Update my name and mobile number',
    description:
      'Mobile numbers are normalised to E.164 (+91XXXXXXXXXX). They are stored but not verified yet.',
  })
  @ApiZodBody('UpdateMeInput', updateMeSchema)
  @ApiOkEnvelope({ name: 'Me', schema: meSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 401, description: 'UNAUTHENTICATED' },
  )
  async updateMe(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(updateMeSchema)) body: z.output<typeof updateMeSchema>,
  ): Promise<Me> {
    return toMe(await this.users.updateProfile(user.id, body));
  }

  @Post('me/devices')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'registerDevice',
    summary: 'Register this phone for push notifications',
    description:
      'Called by the mobile app after sign-in with its Expo push token. Safe to repeat; the token moves to the signed-in account.',
  })
  @ApiZodBody('RegisterDeviceInput', registerDeviceSchema)
  @ApiNoContentResponse({ description: 'Registered' })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 401, description: 'UNAUTHENTICATED' },
  )
  async registerDevice(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(registerDeviceSchema)) body: z.output<typeof registerDeviceSchema>,
  ): Promise<void> {
    await this.users.registerDevice(user.id, body);
  }

  @Delete('me/devices')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'removeDevice',
    summary: 'Stop push notifications to this phone',
    description: 'Called on sign-out. Idempotent; only the caller own token can be removed.',
  })
  @ApiZodBody('RemoveDeviceInput', removeDeviceSchema)
  @ApiNoContentResponse({ description: 'Removed (also when it was not registered)' })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 401, description: 'UNAUTHENTICATED' },
  )
  async removeDevice(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(removeDeviceSchema)) body: z.output<typeof removeDeviceSchema>,
  ): Promise<void> {
    await this.users.removeDevice(user.id, body.token);
  }
}
