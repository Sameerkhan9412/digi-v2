import type { paths, Schemas } from '@digimart/api-client';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { serverApi } from './api';
import { getAccessToken } from './auth/session';
import { ApiUnavailableError, type PageMeta } from './catalog';

/**
 * Server-side fetchers for signed-in pages (buyer dashboard, messages). Never cached:
 * every response depends on the viewer. A 401 sends the user to sign in again; a 404
 * returns null so the page can call notFound().
 */

export type BuyerRequirement = Schemas['BuyerRequirement'];
export type Quotation = Schemas['Quotation'];
export type EnquirySummary = Schemas['EnquirySummaryList'][number];
export type SavedItem = Schemas['SavedItemList'][number];
export type Thread = Schemas['ThreadList'][number];
export type Message = Schemas['Message'];
export type AppNotification = Schemas['NotificationList'][number];
export type NotificationPreference = Schemas['NotificationPreferences'][number];
export type BuyLeadDetail = Schemas['BuyLeadDetail'];

export type Page<T> = { data: T; meta: PageMeta };
export type QuotationQuery = NonNullable<
  paths['/api/v1/buyer/quotations']['get']['parameters']['query']
>;

type Result<T> = { data?: { data: T; meta?: unknown }; response: Response };

export async function authed(loginPath: string) {
  const token = await getAccessToken();
  if (!token) redirect(`/login?callbackUrl=${encodeURIComponent(loginPath)}`);
  return serverApi({ token, cache: 'no-store' });
}

function check(response: Response, loginPath: string): void {
  if (response.status === 401) redirect(`/login?callbackUrl=${encodeURIComponent(loginPath)}`);
}

export function one<T>(result: Result<T>, loginPath: string): T | null {
  if (result.data) return result.data.data;
  check(result.response, loginPath);
  if (result.response.status === 404 || result.response.status === 403) return null;
  throw new ApiUnavailableError(result.response.status);
}

export function page<T>(result: Result<T>, loginPath: string): Page<T> {
  if (result.data) return { data: result.data.data, meta: result.data.meta as PageMeta };
  check(result.response, loginPath);
  throw new ApiUnavailableError(result.response.status);
}

export async function getMyRequirements(pageNumber = 1, limit = 20) {
  const path = '/buyer/requirements';
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/buyer/requirements', {
      params: { query: { page: pageNumber, limit } },
    }),
    path,
  );
}

export async function getMyQuotations(query: QuotationQuery, loginPath = '/buyer/quotes') {
  const api = await authed(loginPath);
  return page(await api.GET('/api/v1/buyer/quotations', { params: { query } }), loginPath);
}

export async function getQuotation(id: string): Promise<Quotation | null> {
  const path = `/buyer/quotes/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/quotations/{id}', { params: { path: { id } } }), path);
}

export async function getMyEnquiries(pageNumber = 1, limit = 20) {
  const path = '/buyer/enquiries';
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/buyer/enquiries', { params: { query: { page: pageNumber, limit } } }),
    path,
  );
}

export async function getSaved(type: 'products' | 'companies', pageNumber = 1, limit = 24) {
  const path = `/buyer/saved?type=${type}`;
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/users/me/saved', {
      params: { query: { type, page: pageNumber, limit } },
    }),
    path,
  );
}

export async function getThreads(limit = 30) {
  const path = '/messages';
  const api = await authed(path);
  return page(await api.GET('/api/v1/threads', { params: { query: { limit } } }), path);
}

export async function getThread(id: string): Promise<Thread | null> {
  const path = `/messages/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/threads/{id}', { params: { path: { id } } }), path);
}

export async function getThreadMessages(id: string, limit = 50) {
  const path = `/messages/${id}`;
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/threads/{id}/messages', {
      params: { path: { id }, query: { limit } },
    }),
    path,
  );
}

export async function getNotifications(pageNumber = 1, limit = 20) {
  const path = '/account/notifications';
  const api = await authed(path);
  return page(
    await api.GET('/api/v1/notifications', { params: { query: { page: pageNumber, limit } } }),
    path,
  );
}

export async function getNotificationPreferences(): Promise<NotificationPreference[]> {
  const path = '/account/notifications';
  const api = await authed(path);
  return one(await api.GET('/api/v1/notifications/preferences'), path) ?? [];
}

/** Buy lead detail; public, but contact details appear for the unlocking seller. */
export const getBuyLead = cache(async (id: string): Promise<BuyLeadDetail | null> => {
  const token = await getAccessToken();
  const result = await serverApi({ token, cache: 'no-store' }).GET('/api/v1/buy-leads/{id}', {
    params: { path: { id } },
  });
  if (result.data) return result.data.data;
  if (result.response.status === 404) return null;
  throw new ApiUnavailableError(result.response.status);
});
