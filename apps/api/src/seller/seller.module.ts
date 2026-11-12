import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { CmsModule } from '../cms/cms.module';
import { LeadsModule } from '../leads/leads.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { SellerCompanyController } from './seller-company.controller';
import { SellerCompanyService } from './seller-company.service';
import { SellerOverviewService } from './seller-overview.service';
import { SellerProductsController } from './seller-products.controller';
import { SellerProductsService } from './seller-products.service';

/** Seller workspace: onboarding, company profile, own catalogue and dashboard overview (ADR-0010). */
@Module({
  imports: [AuthModule, BillingModule, CmsModule, LeadsModule, ReviewsModule],
  controllers: [SellerCompanyController, SellerProductsController],
  providers: [SellerCompanyService, SellerProductsService, SellerOverviewService],
})
export class SellerModule {}
