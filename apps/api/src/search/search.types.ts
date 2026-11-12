import {
  type BusinessType,
  type BuyLeadCard,
  type CompanyCard,
  type CompanySort,
  type ProductCard,
  type ProductSort,
  type SearchFacets,
  type Suggestions,
} from '@digimart/shared';
import { type PageRequest } from '../common/pagination';

export interface ProductSearchParams {
  q?: string;
  /** Category slug or id; subcategories are included. */
  category?: string;
  city?: string;
  state?: string;
  priceMin?: number;
  priceMax?: number;
  businessType?: BusinessType;
  verified?: boolean;
  exporter?: boolean;
  companyId?: string;
  excludeCompanyId?: string;
  excludeIds?: string[];
  featured?: boolean;
  sort: ProductSort;
  page: PageRequest;
}

export interface CompanySearchParams {
  q?: string;
  category?: string;
  city?: string;
  state?: string;
  businessType?: BusinessType;
  verified?: boolean;
  exporter?: boolean;
  exportCountry?: string;
  sort: CompanySort;
  page: PageRequest;
}

export interface BuyLeadSearchParams {
  q?: string;
  category?: string;
  city?: string;
  state?: string;
  sort: 'relevance' | 'newest';
  page: PageRequest;
}

export interface SearchPage<T> {
  items: T[];
  total: number;
  facets: SearchFacets;
}

export interface SearchOptions {
  /** Compute category / city / business-type counts for the filter sidebar. */
  facets?: boolean;
}

export const EMPTY_FACETS: SearchFacets = { categories: [], cities: [], businessTypes: [] };

/**
 * Read model for listing and search (ADR-0008). Phase 1: PostgreSQL full-text + trigram.
 * Phase 5 swaps in Meilisearch behind this same interface; callers do not change.
 */
export abstract class SearchService {
  abstract products(
    params: ProductSearchParams,
    options?: SearchOptions,
  ): Promise<SearchPage<ProductCard>>;
  abstract companies(
    params: CompanySearchParams,
    options?: SearchOptions,
  ): Promise<SearchPage<CompanyCard>>;
  abstract buyLeads(
    params: BuyLeadSearchParams,
    options?: SearchOptions,
  ): Promise<SearchPage<BuyLeadCard>>;
  abstract suggest(q: string): Promise<Suggestions>;
  /**
   * Homepage "Featured products" (ADR-0015): featured products plus Gold+ sellers' best
   * products, at most a few per seller, in an order that rotates daily so every eligible seller
   * gets seen.
   */
  abstract featuredForHome(limit: number, now?: Date): Promise<ProductCard[]>;
}
