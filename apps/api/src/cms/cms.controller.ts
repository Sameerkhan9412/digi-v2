import { Controller, Get, Header, Param } from '@nestjs/common';
import {
  type CmsPage,
  cmsPageSchema,
  type Faq,
  faqSchema,
  type Home,
  homeSchema,
} from '@digimart/shared';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Public } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope } from '../common/zod/zod-openapi';
import { CmsService } from './cms.service';

@ApiTags('cms')
@Controller()
export class CmsController {
  constructor(private readonly cms: CmsService) {}

  @Public()
  @Get('home')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  @ApiOperation({
    operationId: 'getHome',
    summary: 'Homepage blocks in one call',
    description:
      'Banners, stats, trending and browse categories, featured products, latest buy leads, top exporters, brands, testimonials and top cities. Cached 5 minutes.',
  })
  @ApiOkEnvelope({ name: 'Home', schema: homeSchema })
  home(): Promise<Home> {
    return this.cms.home();
  }

  @Public()
  @Get('faqs')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({
    operationId: 'listFaqs',
    summary: 'Help-centre FAQs for buyers, sellers and everyone (managed in the admin panel)',
  })
  @ApiOkEnvelope({ name: 'FaqList', schema: z.array(faqSchema) })
  faqs(): Promise<Faq[]> {
    return this.cms.faqs();
  }

  @Public()
  @Get('pages/:slug')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({
    operationId: 'getPage',
    summary: 'Static page (about, contact, terms, privacy, grievance)',
  })
  @ApiOkEnvelope({ name: 'CmsPage', schema: cmsPageSchema })
  @ApiErrorResponses({ status: 404, description: 'PAGE_NOT_FOUND' })
  page(@Param('slug') slug: string): Promise<CmsPage> {
    return this.cms.page(slug);
  }
}
