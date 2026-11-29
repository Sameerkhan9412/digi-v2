import { describe, expect, it } from 'vitest';
import { adminRevalidationTags, resolveProxyPath } from './proxy-rules';

const segments = (path: string) => path.split('/').slice(1);

describe('resolveProxyPath', () => {
  it.each([
    ['GET', '/api/v1/threads'],
    ['GET', '/api/v1/threads/unread-count'],
    ['POST', '/api/v1/threads/ck123/messages'],
    ['GET', '/api/v1/notifications/unread-count'],
    ['POST', '/api/v1/notifications/n1/read'],
    ['PUT', '/api/v1/notifications/preferences'],
    ['PUT', '/api/v1/users/me/saved/products/p1'],
    ['DELETE', '/api/v1/users/me/saved/companies/c1'],
    ['POST', '/api/v1/enquiries'],
    ['POST', '/api/v1/companies/kerala-spice-traders/contact'],
    ['POST', '/api/v1/products/p1/views'],
    ['POST', '/api/v1/companies/kerala-spice-traders/views'],
    ['GET', '/api/v1/seller/analytics'],
    ['PATCH', '/api/v1/buyer/requirements/r1'],
    ['PATCH', '/api/v1/quotations/q1'],
    ['POST', '/api/v1/buy-leads/r1/unlock'],
    ['POST', '/api/v1/media/sign'],
    ['PATCH', '/api/v1/seller/company'],
    ['GET', '/api/v1/seller/overview'],
    ['POST', '/api/v1/seller/products'],
    ['POST', '/api/v1/seller/products/import'],
    ['POST', '/api/v1/seller/products/p1/duplicate'],
    ['DELETE', '/api/v1/seller/products/p1'],
    ['PATCH', '/api/v1/seller/enquiries/e1'],
    ['GET', '/api/v1/seller/leads'],
    ['POST', '/api/v1/quotations'],
    ['POST', '/api/v1/payments/orders'],
    ['POST', '/api/v1/payments/p1/verify'],
    ['GET', '/api/v1/payments/p1'],
    ['GET', '/api/v1/seller/billing'],
    ['GET', '/api/v1/seller/product-export'],
    ['GET', '/api/v1/seller/invoices/i1/pdf'],
    ['POST', '/api/v1/seller/products/p1/feature'],
    ['GET', '/api/v1/seller/site'],
    ['PATCH', '/api/v1/seller/site'],
    ['POST', '/api/v1/seller/site/publish'],
    ['POST', '/api/v1/seller/site/unpublish'],
    ['POST', '/api/v1/seller/site/domain'],
    ['POST', '/api/v1/seller/site/domain/verify'],
    ['DELETE', '/api/v1/seller/site/domain'],
    ['POST', '/api/v1/realtime/ticket'],
    ['GET', '/api/v1/admin/users'],
    ['POST', '/api/v1/admin/companies/c1/moderate'],
    ['PATCH', '/api/v1/admin/pages/about'],
    ['DELETE', '/api/v1/admin/banners/b1'],
    ['GET', '/api/v1/admin/crm/leads'],
    ['POST', '/api/v1/admin/crm/leads/l1/calls'],
    ['PATCH', '/api/v1/admin/crm/follow-ups/f1'],
    ['POST', '/api/v1/admin/crm/assignments/auto'],
  ])('allows %s %s', (method, path) => {
    expect(resolveProxyPath(segments(path), method)).toBe(path);
  });

  it.each([
    ['POST', '/api/v1/auth/refresh'],
    ['GET', '/api/v1/auth/me'],
    ['DELETE', '/api/v1/threads'],
    ['DELETE', '/api/v1/quotations/q1'],
    ['POST', '/api/v1/payments/webhooks/razorpay'],
    ['POST', '/api/v1/seller/billing'],
    ['PUT', '/api/v1/admin/users/u1'],
    ['GET', '/api/v1/admin'],
    ['GET', '/api/v1/admin/a/b/c/d'],
    ['GET', '/api/v2/threads'],
    ['GET', '/other/v1/threads'],
    ['GET', '/api/v1/threads/../auth/me'],
    ['GET', '/api/v1'],
    ['POST', '/api/v1/seller/company'],
    ['DELETE', '/api/v1/seller/enquiries/e1'],
    ['GET', '/api/v1/products/p1/views'],
    ['POST', '/api/v1/seller/analytics'],
    ['DELETE', '/api/v1/admin/crm/leads/l1'],
    ['POST', '/api/v1/admin/crm/a/b/c/d/e'],
  ])('refuses %s %s', (method, path) => {
    expect(resolveProxyPath(segments(path), method)).toBeNull();
  });

  it('encodes each segment', () => {
    expect(resolveProxyPath(['api', 'v1', 'quotations', 'a b'], 'GET')).toBeNull();
    expect(resolveProxyPath(['api', 'v1', 'quotations', 'abc_1-2'], 'GET')).toBe(
      '/api/v1/quotations/abc_1-2',
    );
  });
});

describe('adminRevalidationTags', () => {
  it.each([
    ['admin/companies/c1/moderate', ['home', 'companies', 'products', 'search', 'categories']],
    ['admin/categories/reorder', ['categories', 'home', 'products', 'search']],
    ['admin/banners/b1', ['home']],
    ['admin/faqs', ['faqs']],
    ['admin/plans/p1', ['pricing']],
    ['admin/pages/about', ['page:about']],
    ['admin/requirements/r1/moderate', ['buy-leads', 'home', 'search']],
    ['admin/reviews/r1', ['reviews', 'products', 'companies']],
    ['admin/activity', []],
    ['seller/products/p1', []],
  ])('%s → %j', (path, tags) => {
    expect(adminRevalidationTags(path)).toEqual(tags);
  });
});
