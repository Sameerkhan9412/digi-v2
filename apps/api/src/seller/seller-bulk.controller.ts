import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  type BulkExportRow,
  bulkExportQuerySchema,
  bulkExportRowSchema,
  type BulkImportResult,
  bulkImportRequestSchema,
  bulkImportResultSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { SellerBulkService } from './seller-bulk.service';

@ApiTags('seller')
@ApiBearerAuth('accessToken')
@Roles('SELLER')
@Controller('seller')
export class SellerBulkController {
  constructor(private readonly bulk: SellerBulkService) {}

  @Post('products/import')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'importSellerProducts',
    summary: 'Bulk-add products from spreadsheet rows (validate first, then create as drafts)',
    description:
      'The client reads the CSV or Excel file and sends up to 200 rows keyed by the template column names (`id`, `name`, `category`, `type`, `description`, `price_min`, `price_max`, `price_unit`, `moq`, `moq_unit`, `brand`, `specifications`, `image_urls`). A row without an `id` creates a draft; a row with the `id` of one of your products updates it (only the filled-in columns; it never publishes, unpublishes or removes photos). `image_urls` holds public https photo links separated by `|`: they are fetched into the product a moment after the import. With `dryRun: true` (the default) nothing is saved and each row reports its errors. With `dryRun: false` the valid rows are saved; invalid rows are skipped and reported.',
  })
  @ApiZodBody('BulkImportRequest', bulkImportRequestSchema)
  @ApiOkEnvelope({ name: 'BulkImportResult', schema: bulkImportResultSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED (shape of the request, not of the rows)' },
    { status: 403, description: 'COMPANY_REQUIRED' },
  )
  import(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(bulkImportRequestSchema))
    body: z.output<typeof bulkImportRequestSchema>,
  ): Promise<BulkImportResult> {
    return this.bulk.import(user, body);
  }

  @Get('product-export')
  @ApiOperation({
    operationId: 'exportSellerProducts',
    summary: 'My products in the bulk upload layout, to edit and upload again',
    description:
      'One page of rows keyed by the upload column names, with `id` filled in and a read-only `status`. Edit the cells you want to change (a blank cell leaves the product as it is) and send the rows to `POST /seller/products/import`.',
  })
  @ApiZodQuery(bulkExportQuerySchema)
  @ApiOkEnvelope(
    { name: 'BulkExportRowList', schema: z.array(bulkExportRowSchema) },
    { paginated: true },
  )
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  async export(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(bulkExportQuerySchema))
    query: z.output<typeof bulkExportQuerySchema>,
  ): Promise<Envelope<BulkExportRow[]>> {
    const page = resolvePage(query);
    const result = await this.bulk.exportPage(user, page);
    return new Envelope(result.rows, pageMeta(result.total, page));
  }
}
