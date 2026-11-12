import { Module } from '@nestjs/common';
import { CmsModule } from '../cms/cms.module';
import {
  PaymentsController,
  PricingController,
  SellerBillingController,
} from './billing.controller';
import { EntitlementsService } from './entitlements.service';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { PlansService } from './plans.service';
import { HttpRazorpayClient, RazorpayClient } from './razorpay.client';

/**
 * Phase 3 monetisation (ADR-0014): plans, credit packs, Razorpay payments, GST invoices and
 * the lead-credit ledger. Other modules enforce limits through EntitlementsService.
 */
@Module({
  imports: [CmsModule],
  controllers: [PricingController, PaymentsController, SellerBillingController],
  providers: [
    { provide: RazorpayClient, useClass: HttpRazorpayClient },
    EntitlementsService,
    InvoicesService,
    PaymentsService,
    PlansService,
  ],
  exports: [EntitlementsService, InvoicesService, PaymentsService, PlansService, RazorpayClient],
})
export class BillingModule {}
