import { Global, Module } from '@nestjs/common';
import { CardsService } from './cards.service';
import { PostgresSearchService } from './postgres-search.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.types';

/**
 * Read model for lists and search. Global so catalog, companies, leads and cms can use it
 * through `SearchService` without importing each other (ADR-0002, ADR-0008).
 */
@Global()
@Module({
  controllers: [SearchController],
  providers: [CardsService, { provide: SearchService, useClass: PostgresSearchService }],
  exports: [SearchService, CardsService],
})
export class SearchModule {}
