import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import {
  type FlipbookPage,
  flipbookPageSchema,
  type PublicFlipbook,
  publicFlipbookSchema,
  type SellerFlipbook,
  sellerFlipbookSchema,
  updateFlipbookSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { FlipbooksService } from './flipbooks.service';

const autoPagesSchema = z.array(flipbookPageSchema);

/** Published flipbooks, for the public viewer and embeds. */
@ApiTags('flipbooks')
@Public()
@Controller('flipbooks')
export class FlipbooksController {
  constructor(private readonly flipbooks: FlipbooksService) {}

  @Get(':slug')
  @ApiOperation({
    operationId: 'getFlipbook',
    summary: "A company's published flipbook with the products on its pages",
    description:
      'Only published flipbooks of approved companies on an Export Package or above. Contact details are not included: visitors enquire through the company page.',
  })
  @ApiOkEnvelope({ name: 'PublicFlipbook', schema: publicFlipbookSchema })
  @ApiErrorResponses({ status: 404, description: 'FLIPBOOK_NOT_FOUND' })
  get(@Param('slug') slug: string): Promise<PublicFlipbook> {
    return this.flipbooks.getPublic(slug);
  }
}

/** "My flipbook": the seller's draft, auto-built pages and publish controls. */
@ApiTags('seller')
@ApiBearerAuth('accessToken')
@Roles('SELLER')
@Controller('seller/flipbook')
export class SellerFlipbookController {
  constructor(private readonly flipbooks: FlipbooksService) {}

  @Get()
  @ApiOperation({
    operationId: 'getSellerFlipbook',
    summary: 'My flipbook: pages, settings, publish state and what blocks publishing',
    description: 'Before the first save, `pages` holds an auto-built draft from the catalogue.',
  })
  @ApiOkEnvelope({ name: 'SellerFlipbook', schema: sellerFlipbookSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  get(@CurrentUser() user: AuthUser): Promise<SellerFlipbook> {
    return this.flipbooks.get(user);
  }

  @Put()
  @ApiOperation({
    operationId: 'saveSellerFlipbook',
    summary: 'Save the flipbook draft (pages and settings replace what is saved)',
    description:
      'Images and the music file must be your own uploads; product pages may only use your own products.',
  })
  @ApiZodBody('UpdateFlipbookInput', updateFlipbookSchema)
  @ApiOkEnvelope({ name: 'SellerFlipbook', schema: sellerFlipbookSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'FLIPBOOK_PLAN_REQUIRED / COMPANY_REQUIRED' },
  )
  save(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(updateFlipbookSchema)) body: z.output<typeof updateFlipbookSchema>,
  ): Promise<SellerFlipbook> {
    return this.flipbooks.save(user, body);
  }

  @Post('auto-pages')
  @ApiOperation({
    operationId: 'buildFlipbookPages',
    summary: 'Build pages from the catalogue (not saved)',
    description: 'A cover, an about page, product pages (4 per page) and a contact page.',
  })
  @ApiOkEnvelope({ name: 'FlipbookPages', schema: autoPagesSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  autoPages(@CurrentUser() user: AuthUser): Promise<FlipbookPage[]> {
    return this.flipbooks.autoPages(user);
  }

  @Post('publish')
  @ApiOperation({ operationId: 'publishSellerFlipbook', summary: 'Publish the saved flipbook' })
  @ApiOkEnvelope({ name: 'SellerFlipbook', schema: sellerFlipbookSchema })
  @ApiErrorResponses({ status: 409, description: 'FLIPBOOK_CANNOT_PUBLISH' })
  publish(@CurrentUser() user: AuthUser): Promise<SellerFlipbook> {
    return this.flipbooks.publish(user);
  }

  @Delete('publish')
  @ApiOperation({ operationId: 'unpublishSellerFlipbook', summary: 'Take the flipbook offline' })
  @ApiOkEnvelope({ name: 'SellerFlipbook', schema: sellerFlipbookSchema })
  unpublish(@CurrentUser() user: AuthUser): Promise<SellerFlipbook> {
    return this.flipbooks.unpublish(user);
  }
}
