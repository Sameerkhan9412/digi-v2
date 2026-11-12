import { Module } from '@nestjs/common';
import { ReviewsService } from './reviews.service';

/** Review storage and aggregates. Endpoints live on the catalog and companies controllers. */
@Module({ providers: [ReviewsService], exports: [ReviewsService] })
export class ReviewsModule {}
