import type { Schemas } from '@digimart/api-client';
import { authed, one, page } from './account';
import { serverApi } from './api';

/** Server-side fetchers for pricing and the seller's billing (ADR-0014). */

export type Pricing = Schemas['Pricing'];
export type PlanView = Pricing['plans'][number];
export type CreditPackView = Pricing['packs'][number];
export type BillingSummary = Schemas['BillingSummary'];
export type InvoiceRow = Schemas['InvoiceList'][number];
export type PaymentRow = Schemas['PaymentRowList'][number];
export type CreditTransaction = Schemas['CreditTransactionList'][number];
export type Quote = Schemas['Order']['quote'];

/** Public plans and packs. Cached five minutes; admin edits revalidate the `pricing` tag. */
export async function getPricing(): Promise<Pricing | null> {
  try {
    const { data } = await serverApi({ next: { revalidate: 300, tags: ['pricing'] } }).GET(
      '/api/v1/pricing',
    );
    return data?.data ?? null;
  } catch {
    return null;
  }
}

export async function getBillingSummary(
  loginPath = '/seller/billing',
): Promise<BillingSummary | null> {
  const api = await authed(loginPath);
  return one(await api.GET('/api/v1/seller/billing'), loginPath);
}

export async function getInvoices(pageNumber = 1) {
  const path = '/seller/billing?tab=invoices';
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/seller/invoices', {
      params: { query: { page: pageNumber, limit: 20 } },
    }),
    path,
  );
}

export async function getPayments(pageNumber = 1) {
  const path = '/seller/billing?tab=payments';
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/seller/payments', {
      params: { query: { page: pageNumber, limit: 20 } },
    }),
    path,
  );
}

export async function getCreditHistory(pageNumber = 1) {
  const path = '/seller/billing?tab=credits';
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/seller/credits', { params: { query: { page: pageNumber, limit: 25 } } }),
    path,
  );
}
