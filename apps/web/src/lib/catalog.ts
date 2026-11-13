import type { paths, Schemas } from '@digimart/api-client';
import { serverApi } from './api';

/**
 * Server-side fetchers for public pages (server-rendered for SEO). Public data is cached in
 * the Next.js data cache and tagged so mutations (e.g. a new review) can revalidate it.
 * A 404 from the API returns null (the page calls notFound()); other failures throw and
 * render the branded error page.
 */

export type ProductCard = Schemas['ProductList'][number];
export type ProductDetail = Schemas['ProductDetail'];
export type CompanyCard = Schemas['CompanyList'][number];
export type CompanyProfile = Schemas['CompanyProfile'];
export type BuyLeadCard = Schemas['BuyLeadList'][number];
export type Review = Schemas['ReviewList'][number];
export type PageMeta = Schemas['PageMeta'];
export type Home = Schemas['Home'];
export type CategoryDetail = Schemas['CategoryDetail'];
export type SearchResult = Schemas['SearchResult'];
export type CmsPage = Schemas['CmsPage'];

export type SearchQuery = NonNullable<paths['/api/v1/search']['get']['parameters']['query']>;
export type ProductQuery = NonNullable<paths['/api/v1/products']['get']['parameters']['query']>;
export type CompanyProductsQuery = NonNullable<
  paths['/api/v1/companies/{slug}/products']['get']['parameters']['query']
>;

export class ApiUnavailableError extends Error {
  constructor(status: number) {
    super(`API request failed with status ${status}`);
  }
}

function unwrap<T>(result: { data?: { data: T; meta?: unknown }; response: Response }): T | null {
  if (result.data) return result.data.data;
  if (result.response.status === 404) return null;
  throw new ApiUnavailableError(result.response.status);
}

function unwrapPage<T>(result: {
  data?: { data: T; meta: PageMeta };
  response: Response;
}): { data: T; meta: PageMeta } | null {
  if (result.data) return { data: result.data.data, meta: result.data.meta };
  if (result.response.status === 404) return null;
  throw new ApiUnavailableError(result.response.status);
}

const FIVE_MINUTES = 300;
const ONE_MINUTE = 60;

export async function getHome(): Promise<Home> {
  const result = await serverApi({ next: { revalidate: FIVE_MINUTES, tags: ['home'] } }).GET(
    '/api/v1/home',
  );
  const home = unwrap(result);
  if (!home) throw new ApiUnavailableError(404);
  return home;
}

export type CompanyQuery = NonNullable<paths['/api/v1/companies']['get']['parameters']['query']>;

export async function getCompanies(query: CompanyQuery) {
  return unwrapPage(
    await serverApi({ next: { revalidate: ONE_MINUTE, tags: ['companies'] } }).GET(
      '/api/v1/companies',
      { params: { query } },
    ),
  );
}

export async function getCategory(slug: string): Promise<CategoryDetail | null> {
  return unwrap(
    await serverApi({
      next: { revalidate: FIVE_MINUTES, tags: ['categories', `category:${slug}`] },
    }).GET('/api/v1/categories/{slug}', {
      params: { path: { slug } },
    }),
  );
}

export async function getProducts(query: ProductQuery) {
  return unwrapPage(
    await serverApi({ next: { revalidate: ONE_MINUTE, tags: ['products'] } }).GET(
      '/api/v1/products',
      { params: { query } },
    ),
  );
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  return unwrap(
    await serverApi({
      next: { revalidate: FIVE_MINUTES, tags: ['products', `product:${slug}`] },
    }).GET('/api/v1/products/{slug}', {
      params: { path: { slug } },
    }),
  );
}

export async function getSimilar(id: string) {
  return unwrap(
    await serverApi({ next: { revalidate: FIVE_MINUTES, tags: ['products'] } }).GET(
      '/api/v1/products/{id}/similar',
      {
        params: { path: { id }, query: { limit: 8 } },
      },
    ),
  );
}

export async function getProductReviews(id: string, slug: string, page = 1) {
  return unwrapPage(
    await serverApi({
      next: { revalidate: FIVE_MINUTES, tags: ['reviews', `product:${slug}`] },
    }).GET('/api/v1/products/{id}/reviews', {
      params: { path: { id }, query: { page, limit: 5 } },
    }),
  );
}

export async function getCompany(slug: string): Promise<CompanyProfile | null> {
  return unwrap(
    await serverApi({
      next: { revalidate: FIVE_MINUTES, tags: ['companies', `company:${slug}`] },
    }).GET('/api/v1/companies/{slug}', {
      params: { path: { slug } },
    }),
  );
}

export async function getCompanyProducts(slug: string, query: CompanyProductsQuery) {
  return unwrapPage(
    await serverApi({
      next: { revalidate: ONE_MINUTE, tags: ['companies', `company:${slug}`] },
    }).GET('/api/v1/companies/{slug}/products', {
      params: { path: { slug }, query },
    }),
  );
}

export async function getCompanyReviews(slug: string, page = 1) {
  return unwrapPage(
    await serverApi({
      next: { revalidate: FIVE_MINUTES, tags: ['companies', 'reviews', `company:${slug}`] },
    }).GET('/api/v1/companies/{slug}/reviews', {
      params: { path: { slug }, query: { page, limit: 10 } },
    }),
  );
}

export async function search(query: SearchQuery) {
  const result = unwrapPage(
    await serverApi({ next: { revalidate: ONE_MINUTE, tags: ['search'] } }).GET('/api/v1/search', {
      params: { query },
    }),
  );
  if (!result) throw new ApiUnavailableError(404);
  return result;
}

export async function getCmsPage(slug: string): Promise<CmsPage | null> {
  return unwrap(
    await serverApi({ next: { revalidate: FIVE_MINUTES, tags: [`page:${slug}`] } }).GET(
      '/api/v1/pages/{slug}',
      {
        params: { path: { slug } },
      },
    ),
  );
}

export type BuyLeadQuery = NonNullable<paths['/api/v1/buy-leads']['get']['parameters']['query']>;

/** Open buy leads (public; never contact details). Cached one minute. */
export async function getBuyLeads(query: BuyLeadQuery) {
  return unwrapPage(
    await serverApi({ next: { revalidate: ONE_MINUTE, tags: ['buy-leads'] } }).GET(
      '/api/v1/buy-leads',
      { params: { query } },
    ),
  );
}

export type Faq = Schemas['FaqList'][number];

/**
 * Help-centre FAQs (admin-managed). Cached five minutes; admin edits revalidate the tag. When
 * the API is down the help page still renders its contact options, so failures return [].
 */
export async function getFaqs(): Promise<Faq[]> {
  try {
    const result = await serverApi({ next: { revalidate: FIVE_MINUTES, tags: ['faqs'] } }).GET(
      '/api/v1/faqs',
    );
    return result.data?.data ?? [];
  } catch {
    return [];
  }
}
