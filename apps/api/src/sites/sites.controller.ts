import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  ERROR_CODES,
  enquiryCreatedSchema,
  type EnquiryCreated,
  type SiteContent,
  siteContentSchema,
  siteEnquirySchema,
  siteHostQuerySchema,
  type SiteResolution,
  siteResolutionSchema,
} from '@digimart/shared';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Public } from '../auth/decorators';
import { AppException } from '../common/errors/app.exception';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { DomainService } from './domain.service';
import { SitesService } from './sites.service';

const tlsAllowedQuerySchema = z.object({ domain: z.string().trim().min(1).max(260) });
const tlsAllowedSchema = z.object({ allowed: z.literal(true) });

/** Seller websites (ADR-0017). Public: called by the web app's site renderer and its forms. */
@ApiTags('sites')
@Public()
@Controller('sites')
export class SitesController {
  constructor(
    private readonly sites: SitesService,
    private readonly domains: DomainService,
  ) {}

  @Get('resolve')
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'resolveSite',
    summary: 'Which seller site a host belongs to, and whether it is live',
    description:
      'Accepts a subdomain of the sites root domain or a verified custom domain (the bare/www twin also resolves; redirect to `canonicalHost`). Cached for 5 minutes. `state` is LIVE, UNPUBLISHED, PLAN_EXPIRED or SUSPENDED: show a placeholder unless LIVE.',
  })
  @ApiZodQuery(siteHostQuerySchema)
  @ApiOkEnvelope({ name: 'SiteResolution', schema: siteResolutionSchema })
  @ApiErrorResponses({ status: 404, description: 'SITE_NOT_FOUND' })
  resolve(
    @Query(new ZodValidationPipe(siteHostQuerySchema)) query: z.output<typeof siteHostQuerySchema>,
  ): Promise<SiteResolution> {
    return this.sites.resolve(query.host);
  }

  @Get('tls-allowed')
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'isSiteCertificateAllowed',
    summary: 'May a TLS certificate be issued for this host? (Caddy on-demand TLS ask)',
    description:
      'Answers 200 for a verified custom domain (and its www/bare twin) or an existing seller subdomain, and 404 for anything else. Called by the edge proxy, not by apps.',
  })
  @ApiZodQuery(tlsAllowedQuerySchema)
  @ApiOkEnvelope({ name: 'TlsAllowed', schema: tlsAllowedSchema })
  @ApiErrorResponses({ status: 404, description: 'SITE_NOT_FOUND' })
  async tlsAllowed(
    @Query(new ZodValidationPipe(tlsAllowedQuerySchema))
    query: z.output<typeof tlsAllowedQuerySchema>,
  ): Promise<z.output<typeof tlsAllowedSchema>> {
    if (!(await this.domains.certificateAllowed(query.domain))) {
      throw new AppException(
        ERROR_CODES.SITE_NOT_FOUND,
        'No certificate for this host.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { allowed: true };
  }

  @Get('content')
  @ApiOperation({
    operationId: 'getSiteContent',
    summary: 'Everything a live site renders: profile, contacts, categories, featured products',
    description:
      "Built from the company's marketplace data and theme settings. Contacts follow the theme's show/hide switches and are not masked (it is the seller's own site). List products with `GET /companies/{slug}/products` and show one with `GET /products/{slug}` (check it belongs to this company).",
  })
  @ApiZodQuery(siteHostQuerySchema)
  @ApiOkEnvelope({ name: 'SiteContent', schema: siteContentSchema })
  @ApiErrorResponses({ status: 404, description: 'SITE_NOT_FOUND / SITE_NOT_LIVE' })
  content(
    @Query(new ZodValidationPipe(siteHostQuerySchema)) query: z.output<typeof siteHostQuerySchema>,
  ): Promise<SiteContent> {
    return this.sites.content(query.host);
  }

  @Post('enquiries')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createSiteEnquiry',
    summary: "Send an enquiry from a seller's website",
    description:
      "Creates a normal Enquiry with source=WEBSITE in the seller's inbox and notifies them. `productId`, when sent, must be one of this site's products. Leave `website` empty (spam trap).",
  })
  @ApiZodBody('SiteEnquiryInput', siteEnquirySchema)
  @ApiOkEnvelope({ name: 'EnquiryCreated', schema: enquiryCreatedSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 404, description: 'SITE_NOT_FOUND / SITE_NOT_LIVE / PRODUCT_NOT_FOUND' },
    { status: 429, description: 'RATE_LIMITED' },
  )
  enquire(
    @Body(new ZodValidationPipe(siteEnquirySchema)) body: z.output<typeof siteEnquirySchema>,
  ): Promise<EnquiryCreated> {
    return this.sites.enquire(body);
  }
}
