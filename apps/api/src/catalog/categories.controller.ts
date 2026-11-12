import { Controller, Get, Header, Param } from '@nestjs/common';
import {
  type CategoryDetail,
  categoryDetailSchema,
  type CategoryTree,
  categoryTreeSchema,
} from '@digimart/shared';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope } from '../common/zod/zod-openapi';
import { CategoriesService } from './categories.service';

@ApiTags('catalog')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  @ApiOperation({
    operationId: 'listCategories',
    summary: 'Category tree',
    description:
      'Active top-level categories with their subcategories, in display order. Cached for 5 minutes.',
  })
  @ApiOkEnvelope({ name: 'CategoryTree', schema: categoryTreeSchema })
  list(): Promise<CategoryTree> {
    return this.categories.tree();
  }

  @Public()
  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  @ApiOperation({
    operationId: 'getCategory',
    summary: 'Category detail',
    description:
      'Breadcrumb, subcategories with product counts, SEO intro and suggested specification labels.',
  })
  @ApiOkEnvelope({ name: 'CategoryDetail', schema: categoryDetailSchema })
  @ApiErrorResponses({ status: 404, description: 'CATEGORY_NOT_FOUND' })
  detail(@Param('slug') slug: string): Promise<CategoryDetail> {
    return this.categories.detail(slug);
  }
}
