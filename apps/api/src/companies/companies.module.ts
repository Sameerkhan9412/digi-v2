import { Module } from '@nestjs/common';
import { ReviewsModule } from '../reviews/reviews.module';
import { CompaniesController } from './companies.controller';
import { CompaniesService } from './companies.service';

/** Public company profiles and listings. Seller onboarding (POST/PATCH /seller/company) arrives in 1c. */
@Module({
  imports: [ReviewsModule],
  controllers: [CompaniesController],
  providers: [CompaniesService],
  exports: [CompaniesService],
})
export class CompaniesModule {}
