import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { CaddyDomainProvider, DomainProvider } from './domain-provider';
import { DomainService } from './domain.service';
import { SellerSiteController } from './seller-site.controller';
import { SiteEditorService } from './site-editor.service';
import { SitesController } from './sites.controller';
import { SitesService } from './sites.service';

/** Seller websites on subdomains and custom domains (ADR-0017). */
@Module({
  imports: [LeadsModule, ReviewsModule],
  controllers: [SitesController, SellerSiteController],
  providers: [
    SitesService,
    SiteEditorService,
    DomainService,
    { provide: DomainProvider, useClass: CaddyDomainProvider },
  ],
  exports: [SitesService],
})
export class SitesModule {}
