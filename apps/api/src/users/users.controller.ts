import { Body, Controller, Patch } from '@nestjs/common';
import { type Me, meSchema, updateMeSchema } from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
}
