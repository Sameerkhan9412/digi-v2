import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { MessagingModule } from '../messaging/messaging.module';
import { BuyLeadsController } from './buy-leads.controller';
import { EnquiriesController } from './enquiries.controller';
import { EnquiriesService } from './enquiries.service';
import { GuestClaimService } from './guest-claim.service';
import { RequirementsService } from './requirements.service';

/** Leads: enquiries, requirements (buy leads), unlocks and contact reveals (ADR-0009). */
@Module({
  imports: [MessagingModule, BillingModule],
  controllers: [EnquiriesController, BuyLeadsController],
  providers: [EnquiriesService, RequirementsService, GuestClaimService],
  exports: [EnquiriesService, RequirementsService, GuestClaimService],
})
export class LeadsModule {}
