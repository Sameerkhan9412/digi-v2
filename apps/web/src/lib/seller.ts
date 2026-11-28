import type { paths, Schemas } from '@digimart/api-client';
import { type FlipbookPage, parseStoredPages } from '@digimart/shared';
import { authed, one, page } from './account';

/** Server-side fetchers for the seller workspace (never cached; viewer-specific). */

export type SellerCompany = Schemas['SellerCompany'];
export type SellerOverview = Schemas['SellerOverview'];
export type SellerCategoryOption = Schemas['SellerCategoryOptionList'][number];
export type SellerProductRow = Schemas['SellerProductRowList'][number];
export type SellerProductDetail = Schemas['SellerProductDetail'];
export type SellerEnquiryDetail = Schemas['SellerEnquiryDetail'];
export type SellerLead = Schemas['SellerLeadList'][number];
export type SellerFlipbook = Omit<Schemas['SellerFlipbook'], 'pages'> & {
  pages: FlipbookPage[];
};

type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } }
  ? NonNullable<Q>
  : never;
export type SellerProductQuery = Query<'/api/v1/seller/products'>;
export type SellerEnquiryQuery = Query<'/api/v1/seller/enquiries'>;
export type SellerLeadQuery = Query<'/api/v1/seller/leads'>;
export type SellerQuotationQuery = Query<'/api/v1/seller/quotations'>;

export async function getSellerCompany(): Promise<SellerCompany | null> {
  const path = '/seller/profile';
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/company'), path);
}

export async function getSellerOverview(): Promise<SellerOverview | null> {
  const api = await authed('/seller');
  return one(await api.GET('/api/v1/seller/overview'), '/seller');
}

export async function getSellerCategories(): Promise<SellerCategoryOption[]> {
  const path = '/seller/products';
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/categories'), path) ?? [];
}

export async function getSellerProducts(query: SellerProductQuery) {
  const path = '/seller/products';
  const api = await authed(path);
  return page(await api.GET('/api/v1/seller/products', { params: { query } }), path);
}

export async function getSellerProduct(id: string): Promise<SellerProductDetail | null> {
  const path = `/seller/products/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/products/{id}', { params: { path: { id } } }), path);
}

export async function getSellerEnquiries(query: SellerEnquiryQuery) {
  const path = '/seller/enquiries';
  const api = await authed(path);
  return page(await api.GET('/api/v1/seller/enquiries', { params: { query } }), path);
}

export async function getSellerEnquiry(id: string): Promise<SellerEnquiryDetail | null> {
  const path = `/seller/enquiries/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/enquiries/{id}', { params: { path: { id } } }), path);
}

export async function getSellerQuotations(query: SellerQuotationQuery) {
  const path = '/seller/quotations';
  const api = await authed(path);
  return page(await api.GET('/api/v1/seller/quotations', { params: { query } }), path);
}

export async function getSellerLeads(query: SellerLeadQuery) {
  const path = '/seller/leads';
  const api = await authed(path);
  return page(await api.GET('/api/v1/seller/leads', { params: { query } }), path);
}

export type SellerAnalytics = Schemas['SellerAnalytics'];

export async function getSellerAnalytics(days: 30 | 90): Promise<SellerAnalytics | null> {
  const path = '/seller/analytics';
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/analytics', { params: { query: { days } } }), path);
}

export type SellerSite = Schemas['SellerSite'];
export type SellerSitePreview = Schemas['SiteContent'];

/** "My Website": theme, address and publish state. */
export async function getSellerSite(): Promise<SellerSite | null> {
  const path = '/seller/website';
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/site'), path);
}

/** The saved site as visitors will see it, whether or not it is published. */
export async function getSellerSitePreview(): Promise<SellerSitePreview | null> {
  const path = '/seller/website';
  const api = await authed(path);
  return one(await api.GET('/api/v1/seller/site/preview'), path);
}

export async function getSellerFlipbook(): Promise<SellerFlipbook | null> {
  const path = '/seller/flipbook';
  const api = await authed(path);
  const data = one(await api.GET('/api/v1/seller/flipbook'), path);
  if (!data) return null;
  return { ...data, pages: parseStoredPages(data.pages) };
}
