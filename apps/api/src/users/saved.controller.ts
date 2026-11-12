import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  type SavedIds,
  savedIdsSchema,
  type SavedItem,
  savedItemSchema,
  savedListQuerySchema,
  savedStateSchema,
  SAVED_TYPES,
  type SavedType,
} from '@digimart/shared';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { SavedService } from './saved.service';

const savedListSchema = z.array(savedItemSchema);
const typePipe = new ParseEnumPipe(Object.fromEntries(SAVED_TYPES.map((t) => [t, t])));
const typeParam = ApiParam({ name: 'type', enum: SAVED_TYPES });

@ApiTags('users')
@ApiBearerAuth('accessToken')
@Controller('users/me/saved')
export class SavedController {
  constructor(private readonly saved: SavedService) {}

  @Get()
  @ApiOperation({
    operationId: 'listSaved',
    summary: 'My saved products or suppliers',
    description: 'Only items that are still live are listed.',
  })
  @ApiZodQuery(savedListQuerySchema)
  @ApiOkEnvelope({ name: 'SavedItemList', schema: savedListSchema }, { paginated: true })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(savedListQuerySchema))
    query: z.output<typeof savedListQuerySchema>,
  ): Promise<Envelope<SavedItem[]>> {
    const page = resolvePage(query);
    const result = await this.saved.list(user.id, query.type, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('ids')
  @ApiOperation({
    operationId: 'getSavedIds',
    summary: 'Ids of everything I saved (to render "saved" hearts on cards)',
  })
  @ApiOkEnvelope({ name: 'SavedIds', schema: savedIdsSchema })
  ids(@CurrentUser() user: AuthUser): Promise<SavedIds> {
    return this.saved.ids(user.id);
  }

  @Put(':type/:id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @typeParam
  @ApiOperation({ operationId: 'saveItem', summary: 'Save a product or supplier (idempotent)' })
  @ApiOkEnvelope({ name: 'SavedState', schema: savedStateSchema })
  @ApiErrorResponses(
    { status: 404, description: 'PRODUCT_NOT_FOUND / COMPANY_NOT_FOUND' },
    { status: 409, description: 'SAVED_LIMIT_REACHED' },
  )
  async save(
    @CurrentUser() user: AuthUser,
    @Param('type', typePipe) type: SavedType,
    @Param('id') id: string,
  ): Promise<z.output<typeof savedStateSchema>> {
    await this.saved.save(user.id, type, id);
    return { saved: true };
  }

  @Delete(':type/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @typeParam
  @ApiOperation({ operationId: 'unsaveItem', summary: 'Remove a saved product or supplier' })
  @ApiNoContentResponse({ description: 'Removed (also when it was not saved)' })
  async unsave(
    @CurrentUser() user: AuthUser,
    @Param('type', typePipe) type: SavedType,
    @Param('id') id: string,
  ): Promise<void> {
    await this.saved.unsave(user.id, type, id);
  }
}
