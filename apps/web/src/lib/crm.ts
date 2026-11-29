import type { paths, Schemas } from '@digimart/api-client';
import { authed, one, page } from './account';
import { ApiUnavailableError } from './catalog';

/** Server-side fetchers for Smart TeleCRM (never cached; the API checks the CRM role). */

export type CrmDashboard = Schemas['CrmDashboard'];
export type CrmLeadRow = Schemas['CrmLeadList'][number];
export type CrmMe = Schemas['CrmMe'];
export type CrmLeadQuery = NonNullable<
  paths['/api/v1/admin/crm/leads']['get']['parameters']['query']
>;

export async function getCrmMe(): Promise<CrmMe> {
  const path = '/admin/telecrm';
  const api = await authed(path);
  const me = one(await api.GET('/api/v1/admin/crm/me'), path);
  if (!me) throw new ApiUnavailableError(403);
  return me;
}

export async function getCrmDashboard(): Promise<CrmDashboard> {
  const path = '/admin/telecrm';
  const api = await authed(path);
  const dashboard = one(await api.GET('/api/v1/admin/crm/dashboard'), path);
  if (!dashboard) throw new ApiUnavailableError(404);
  return dashboard;
}

export async function getCrmLeads(query: CrmLeadQuery) {
  const path = '/admin/telecrm/leads';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/crm/leads', { params: { query } }), path);
}

/** The ready-made lead views, in sidebar order. Every dashboard card links to one of these. */
export const CRM_VIEWS = [
  { view: 'all', label: 'All leads' },
  { view: 'new_registrations', label: 'New registrations' },
  { view: 'super_hot', label: 'Super hot' },
  { view: 'hot', label: 'Hot' },
  { view: 'warm', label: 'Warm' },
  { view: 'cold', label: 'Cold' },
  { view: 'call_first', label: 'Call first' },
  { view: 'mine', label: 'My assigned' },
] as const;

export const leadsHref = (params: Record<string, string>) =>
  `/admin/telecrm/leads?${new URLSearchParams(params).toString()}`;
