/** Constants shared by CRM server pages and client forms (no server-only imports here). */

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

/** Plain-language labels for call outcomes (the same words the API stores). */
export const CALL_OUTCOMES = [
  ['CONNECTED', 'Connected'],
  ['INTERESTED', 'Interested'],
  ['NOT_INTERESTED', 'Not interested'],
  ['NO_ANSWER', 'No answer'],
  ['BUSY', 'Busy'],
  ['SWITCHED_OFF', 'Switched off'],
  ['WRONG_NUMBER', 'Wrong number'],
  ['CALLBACK_REQUESTED', 'Callback requested'],
  ['FOLLOW_UP_REQUIRED', 'Follow-up required'],
  ['PAYMENT_PENDING', 'Payment pending'],
  ['CONVERTED', 'Converted'],
  ['DO_NOT_CONTACT', 'Do not contact'],
] as const;
export const outcomeLabel = (outcome: string) =>
  CALL_OUTCOMES.find(([key]) => key === outcome)?.[1] ?? outcome;
