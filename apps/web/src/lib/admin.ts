import type { paths, Schemas } from '@digimart/api-client';
import { authed, one, page } from './account';
import { ApiUnavailableError } from './catalog';

/** Server-side fetchers for the admin panel (never cached; middleware limits /admin to admins). */

export type AdminDashboard = Schemas['AdminDashboard'];
export type AuditEntry = Schemas['AuditEntryList'][number];
export type AdminCompanyRow = Schemas['AdminCompanyRowList'][number];
export type AdminCompanyDetail = Schemas['AdminCompanyDetail'];
export type AdminProductRow = Schemas['AdminProductRowList'][number];
export type AdminProductDetail = Schemas['AdminProductDetail'];
export type AdminCategory = Schemas['AdminCategoryList'][number];
export type AdminBanner = Schemas['AdminBannerList'][number];
export type AdminBrand = Schemas['AdminBrandList'][number];
export type AdminTestimonial = Schemas['AdminTestimonialList'][number];
export type AdminStat = Schemas['AdminStatList'][number];
export type AdminFaq = Schemas['AdminFaqList'][number];
export type AdminPageRow = Schemas['AdminPageRowList'][number];
export type AdminPage = Schemas['AdminPage'];
export type AdminRequirement = Schemas['AdminRequirementList'][number];
export type AdminReview = Schemas['AdminReviewList'][number];
export type AdminUser = Schemas['AdminUserList'][number];

type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } }
  ? NonNullable<Q>
  : never;
export type AdminCompanyQuery = Query<'/api/v1/admin/companies'>;
export type AdminProductQuery = Query<'/api/v1/admin/products'>;
export type AdminRequirementQuery = Query<'/api/v1/admin/requirements'>;
export type AdminReviewQuery = Query<'/api/v1/admin/reviews'>;
export type AdminUserQuery = Query<'/api/v1/admin/users'>;
export type AuditQuery = Query<'/api/v1/admin/activity'>;

/** For lists that must exist: anything but data is an outage. */
function required<T>(value: T | null): T {
  if (value === null) throw new ApiUnavailableError(404);
  return value;
}

export async function getAdminDashboard(): Promise<AdminDashboard> {
  const api = await authed('/admin');
  return required(one(await api.GET('/api/v1/admin/dashboard'), '/admin'));
}

export async function getAdminActivity(query: AuditQuery) {
  const path = '/admin/activity';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/activity', { params: { query } }), path);
}

export async function getAdminCompanies(query: AdminCompanyQuery) {
  const path = '/admin/sellers';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/companies', { params: { query } }), path);
}

export async function getAdminCompany(id: string): Promise<AdminCompanyDetail | null> {
  const path = `/admin/sellers/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/admin/companies/{id}', { params: { path: { id } } }), path);
}

export async function getAdminProducts(query: AdminProductQuery) {
  const path = '/admin/products';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/products', { params: { query } }), path);
}

export async function getAdminProduct(id: string): Promise<AdminProductDetail | null> {
  const path = `/admin/products/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/admin/products/{id}', { params: { path: { id } } }), path);
}

export async function getAdminCategories(): Promise<AdminCategory[]> {
  const path = '/admin/categories';
  const api = await authed(path);
  return required(one(await api.GET('/api/v1/admin/categories'), path));
}

export async function getAdminHomepage() {
  const path = '/admin/homepage';
  const api = await authed(path);
  const [banners, brands, testimonials, stats] = await Promise.all([
    api.GET('/api/v1/admin/banners'),
    api.GET('/api/v1/admin/brands'),
    api.GET('/api/v1/admin/testimonials'),
    api.GET('/api/v1/admin/stats'),
  ]);
  return {
    banners: required(one(banners, path)),
    brands: required(one(brands, path)),
    testimonials: required(one(testimonials, path)),
    stats: required(one(stats, path)),
  };
}

export async function getAdminFaqs(): Promise<AdminFaq[]> {
  const path = '/admin/faqs';
  const api = await authed(path);
  return required(one(await api.GET('/api/v1/admin/faqs'), path));
}

export async function getAdminPages(): Promise<AdminPageRow[]> {
  const path = '/admin/pages';
  const api = await authed(path);
  return required(one(await api.GET('/api/v1/admin/pages'), path));
}

export async function getAdminPage(slug: string): Promise<AdminPage | null> {
  const path = `/admin/pages/${slug}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/admin/pages/{slug}', { params: { path: { slug } } }), path);
}

export async function getAdminRequirements(query: AdminRequirementQuery) {
  const path = '/admin/buy-leads';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/requirements', { params: { query } }), path);
}

export async function getAdminReviews(query: AdminReviewQuery) {
  const path = '/admin/reviews';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/reviews', { params: { query } }), path);
}

export async function getAdminUsers(query: AdminUserQuery) {
  const path = '/admin/users';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/users', { params: { query } }), path);
}

/* ───────────── billing (Phase 3, ADR-0014) ───────────── */

export type AdminPlan = Schemas['AdminPlanList'][number];
export type AdminCreditPack = Schemas['AdminCreditPackList'][number];
export type AdminPaymentRow = Schemas['AdminPaymentRowList'][number];
export type AdminPaymentDetail = Schemas['AdminPaymentDetail'];
export type AdminPaymentQuery = Query<'/api/v1/admin/payments'>;
export type CompanyCredits = Schemas['CompanyCredits'];
export type CompanyBilling = Schemas['BillingSummary'];

export async function getAdminPlansAndPacks() {
  const path = '/admin/plans';
  const api = await authed(path);
  const [plans, packs] = await Promise.all([
    api.GET('/api/v1/admin/plans'),
    api.GET('/api/v1/admin/credit-packs'),
  ]);
  return { plans: required(one(plans, path)), packs: required(one(packs, path)) };
}

export async function getAdminPayments(query: AdminPaymentQuery) {
  const path = '/admin/payments';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/payments', { params: { query } }), path);
}

export async function getAdminPayment(id: string): Promise<AdminPaymentDetail | null> {
  const path = `/admin/payments/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/admin/payments/{id}', { params: { path: { id } } }), path);
}

export async function getAdminCompanyBilling(id: string) {
  const path = `/admin/sellers/${id}`;
  const api = await authed(path);
  const [billing, credits] = await Promise.all([
    api.GET('/api/v1/admin/companies/{id}/billing', { params: { path: { id } } }),
    api.GET('/api/v1/admin/companies/{id}/credits', { params: { path: { id } } }),
  ]);
  return { billing: one(billing, path), credits: one(credits, path) };
}
