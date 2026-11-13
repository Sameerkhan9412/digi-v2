import { Global, Module } from '@nestjs/common';
import { MeiliClient } from '@digimart/shared/server';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { CardsService } from './cards.service';
import { MeilisearchService } from './meilisearch.service';
import { PostgresSearchService } from './postgres-search.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.types';

/**
 * Read model for lists and search. Global so catalog, companies, leads and cms can use it
 * through `SearchService` without importing each other (ADR-0002, ADR-0008).
 *
 * PostgreSQL by default; Meilisearch when MEILI_HOST is set, with PostgreSQL as the fallback
 * (ADR-0020).
 */
@Global()
@Module({
  controllers: [SearchController],
  providers: [
    CardsService,
    PostgresSearchService,
    {
      provide: SearchService,
      inject: [ENV, PostgresSearchService, CardsService, PrismaService],
      useFactory: (
        env: ApiEnv,
        postgres: PostgresSearchService,
        cards: CardsService,
        prisma: PrismaService,
      ): SearchService =>
        env.MEILI_HOST
          ? new MeilisearchService(
              new MeiliClient({
                host: env.MEILI_HOST,
                apiKey: env.MEILI_API_KEY,
                timeoutMs: 2_000,
              }),
              postgres,
              cards,
              prisma,
            )
          : postgres,
    },
  ],
  exports: [SearchService, CardsService],
})
export class SearchModule {}
