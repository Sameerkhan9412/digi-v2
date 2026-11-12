import { Module } from '@nestjs/common';
import { ReviewsModule } from '../reviews/reviews.module';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

/** Catalogue: categories, products, product reviews. Seller product CRUD arrives in Phase 1c. */
@Module({
  imports: [ReviewsModule],
  controllers: [CategoriesController, ProductsController],
  providers: [CategoriesService, ProductsService],
  exports: [CategoriesService, ProductsService],
})
export class CatalogModule {}
