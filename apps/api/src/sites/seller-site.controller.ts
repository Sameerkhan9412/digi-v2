import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  connectDomainSchema,
  type SellerSite,
  sellerSiteSchema,
  type SiteContent,
  siteContentSchema,
  updateSiteSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { DomainService } from './domain.service';
import { SiteEditorService } from './site-editor.service';
import { SitesService } from './sites.service';

/** "My Website": the seller's theme editor, address and publish controls (ADR-0018). */
@ApiTags('seller')
@ApiBearerAuth('accessToken')
@Roles('SELLER')
@Controller('seller/site')
export class SellerSiteController {
  constructor(
    private readonly editor: SiteEditorService,
    private readonly sites: SitesService,
    private readonly domains: DomainService,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'getSellerSite',
    summary: 'My website: theme, address, publish state and what blocks publishing',
  })
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  get(@CurrentUser() user: AuthUser): Promise<SellerSite> {
    return this.editor.get(user.companyId ?? '');
  }

  @Patch()
  @ApiOperation({
    operationId: 'updateSellerSite',
    summary: 'Save any part of the theme, or choose the subdomain',
    description:
      'Send only the fields to change; the rest are kept. `tagline` and `gaId` accept null to clear. The subdomain can be changed only while the site is not published. Images must be Cloudinary uploads.',
  })
  @ApiZodBody('UpdateSiteInput', updateSiteSchema)
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' },
    { status: 409, description: 'SUBDOMAIN_TAKEN / SUBDOMAIN_LOCKED' },
  )
  update(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(updateSiteSchema)) body: z.output<typeof updateSiteSchema>,
  ): Promise<SellerSite> {
    return this.editor.update(user.companyId ?? '', body);
  }

  @Post('publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'publishSellerSite',
    summary: 'Put my website live',
    description:
      'Needs an approved company, a plan of Silver or above, and a chosen subdomain; `GET /seller/site` lists what is missing in `blockers`.',
  })
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses(
    { status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' },
    { status: 409, description: 'SITE_CANNOT_PUBLISH' },
  )
  publish(@CurrentUser() user: AuthUser): Promise<SellerSite> {
    return this.editor.publish(user.companyId ?? '');
  }

  @Post('unpublish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'unpublishSellerSite',
    summary: 'Take my website offline (visitors see a friendly placeholder)',
  })
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  unpublish(@CurrentUser() user: AuthUser): Promise<SellerSite> {
    return this.editor.unpublish(user.companyId ?? '');
  }

  @Post('domain')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'connectSellerDomain',
    summary: 'Connect my own domain',
    description:
      'Returns the DNS records to add: a TXT record that proves ownership and a CNAME (or an A record for a bare domain) that sends visitors to Digimart 360. The domain is checked automatically for 72 hours; `POST /seller/site/domain/verify` checks it now. Needs a Gold plan or above.',
  })
  @ApiZodBody('ConnectDomainInput', connectDomainSchema)
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED / DOMAIN_RESERVED' },
    { status: 403, description: 'DOMAIN_PLAN_REQUIRED / COMPANY_REQUIRED' },
    { status: 409, description: 'DOMAIN_TAKEN' },
  )
  async connectDomain(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(connectDomainSchema)) body: z.output<typeof connectDomainSchema>,
  ): Promise<SellerSite> {
    await this.domains.connect(user.companyId ?? '', body.domain);
    return this.editor.get(user.companyId ?? '');
  }

  @Post('domain/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'verifySellerDomain',
    summary: 'Check the DNS of my domain now',
    description:
      'When the TXT record is found the domain becomes verified and the website moves to it; the certificate is issued on the first visit. Otherwise `domain.error` says what is missing.',
  })
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses(
    { status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' },
    { status: 409, description: 'DOMAIN_NOT_CONNECTED' },
  )
  async verifyDomain(@CurrentUser() user: AuthUser): Promise<SellerSite> {
    await this.domains.verify(user.companyId ?? '');
    return this.editor.get(user.companyId ?? '');
  }

  @Delete('domain')
  @ApiOperation({
    operationId: 'removeSellerDomain',
    summary: 'Disconnect my domain (the website stays on its Digimart 360 address)',
  })
  @ApiOkEnvelope({ name: 'SellerSite', schema: sellerSiteSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  async removeDomain(@CurrentUser() user: AuthUser): Promise<SellerSite> {
    await this.domains.remove(user.companyId ?? '');
    return this.editor.get(user.companyId ?? '');
  }

  @Get('preview')
  @ApiOperation({
    operationId: 'getSellerSitePreview',
    summary: 'My website content as visitors will see it, whether or not it is published',
    description:
      'Same shape as `GET /sites/content`, built from the saved theme. Used by the editor preview.',
  })
  @ApiOkEnvelope({ name: 'SiteContent', schema: siteContentSchema })
  @ApiErrorResponses({ status: 403, description: 'FORBIDDEN / COMPANY_REQUIRED' })
  async preview(@CurrentUser() user: AuthUser): Promise<SiteContent> {
    await this.editor.get(user.companyId ?? ''); // company required
    return this.sites.previewContent(user.companyId ?? '');
  }
}
