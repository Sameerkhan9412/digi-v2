import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  type CompanySort,
  type SearchQuery,
  type SearchResult,
  searchQuerySchema,
  searchResultSchema,
  suggestionsSchema,
  suggestQuerySchema,
  type Suggestions,
} from '@digimart/shared';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { Public } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { SearchService } from './search.types';

const COMPANY_SORTS: Record<string, CompanySort> = { newest: 'newest', name: 'name' };

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Public()
  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'search',
    summary: 'Search products, companies or buy leads',
    description:
      '`type` picks the tab. Full-text with typo tolerance; `q` supports "quoted phrases", OR and -exclusions. Filters that do not apply to a type are ignored. `data.facets` feeds the filter sidebar.',
  })
  @ApiZodQuery(searchQuerySchema)
  @ApiOkEnvelope({ name: 'SearchResult', schema: searchResultSchema }, { paginated: true })
  @ApiErrorResponses({ status: 400, description: 'VALIDATION_FAILED / INVALID_CURSOR' })
  async find(
    @Query(new ZodValidationPipe(searchQuerySchema)) query: SearchQuery,
  ): Promise<Envelope<SearchResult>> {
    const page = resolvePage(query);
    const common = {
      q: query.q,
      category: query.category,
      city: query.city,
      state: query.state,
      page,
    };

    if (query.type === 'companies') {
      const result = await this.search.companies(
        {
          ...common,
          businessType: query.businessType,
          verified: query.verified,
          exporter: query.exporter,
          sort: COMPANY_SORTS[query.sort] ?? 'relevance',
        },
        { facets: true },
      );
      return new Envelope(
        { type: 'companies', items: result.items, facets: result.facets },
        pageMeta(result.total, page),
      );
    }

    if (query.type === 'buy-leads') {
      const result = await this.search.buyLeads(
        { ...common, sort: query.sort === 'newest' ? 'newest' : 'relevance' },
        { facets: true },
      );
      return new Envelope(
        { type: 'buy-leads', items: result.items, facets: result.facets },
        pageMeta(result.total, page),
      );
    }

    const result = await this.search.products(
      {
        ...common,
        priceMin: query.priceMin,
        priceMax: query.priceMax,
        businessType: query.businessType,
        verified: query.verified,
        exporter: query.exporter,
        sort: query.sort === 'name' ? 'relevance' : query.sort,
      },
      { facets: true },
    );
    return new Envelope(
      { type: 'products', items: result.items, facets: result.facets },
      pageMeta(result.total, page),
    );
  }

  @Public()
  @Get('suggest')
  @Header('Cache-Control', 'public, max-age=60')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'searchSuggest',
    summary: 'Autocomplete suggestions',
    description:
      'Products, categories and companies matching at least 2 characters (prefix, infix and typo-tolerant).',
  })
  @ApiZodQuery(suggestQuerySchema)
  @ApiOkEnvelope({ name: 'Suggestions', schema: suggestionsSchema })
  suggest(
    @Query(new ZodValidationPipe(suggestQuerySchema)) query: z.output<typeof suggestQuerySchema>,
  ): Promise<Suggestions> {
    return this.search.suggest(query.q);
  }
}
