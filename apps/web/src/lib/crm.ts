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

export type CrmLeadDetail = Schemas['CrmLeadDetail'];
export type CrmFollowUpRow = Schemas['CrmFollowUpList'][number];
export type CrmCallRow = Schemas['CrmCallList'][number];
export type CrmTeamMember = Schemas['CrmTeamList'][number];
export type CrmFollowUpQuery = NonNullable<
  paths['/api/v1/admin/crm/follow-ups']['get']['parameters']['query']
>;
export type CrmCallQuery = NonNullable<
  paths['/api/v1/admin/crm/calls']['get']['parameters']['query']
>;

export async function getCrmLead(id: string): Promise<CrmLeadDetail | null> {
  const path = `/admin/telecrm/leads/${id}`;
  const api = await authed(path);
  return one(await api.GET('/api/v1/admin/crm/leads/{id}', { params: { path: { id } } }), path);
}

export async function getCrmFollowUps(query: CrmFollowUpQuery) {
  const path = '/admin/telecrm/follow-ups';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/crm/follow-ups', { params: { query } }), path);
}

export async function getCrmCalls(query: CrmCallQuery) {
  const path = '/admin/telecrm/calls';
  const api = await authed(path);
  return page(await api.GET('/api/v1/admin/crm/calls', { params: { query } }), path);
}

export async function getCrmTeam(): Promise<CrmTeamMember[]> {
  const path = '/admin/telecrm/team';
  const api = await authed(path);
  const team = one(await api.GET('/api/v1/admin/crm/team'), path);
  if (!team) throw new ApiUnavailableError(404);
  return team;
}

export { CALL_OUTCOMES, CRM_VIEWS, leadsHref, outcomeLabel } from './crm-constants';
