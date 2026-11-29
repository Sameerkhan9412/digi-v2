# ADR-0029: Smart TeleCRM workflow: profile, calls, follow-ups, assignment and team

- Status: Accepted
- Date: 2026-12-02
- Roles: system architect, software engineer, UI/UX designer

## Context

ADR-0028 added lead creation, scoring, the dashboard and the lead table. Telecallers still
could not see a customer's full story, record a call, schedule a follow-up, or be given leads, and
only admins could open the CRM pages.

## Decision

1. **Customer 360** (`GET /admin/crm/leads/:id`) is assembled from live portal data: contact and
   business details, products, buying activity, current plan, Razorpay-confirmed payments, recent
   sign-ins, the activity timeline, every score change with its reason, tags, calls, notes,
   follow-ups and history. Private message contents, passwords, OTPs and payment credentials are
   never read.
2. **Calls are entered by people.** A call log stores the outcome, response, interest, needs,
   notes and next call time. Duration is stored only when the caller types it. Provider and
   recording columns exist for a future telephony integration and stay empty. Click-to-call uses
   the device dialer (`tel:`).
3. **One rule decides what an outcome does** (`outcomeEffect` in `@digimart/shared`): whether it
   counts as first contact, the new status, the follow-up kind, and do-not-contact. An unanswered
   call never moves a lead forward. Callbacks and follow-ups require a future time. Do not
   contact closes every open follow-up, blocks further calls and removes the lead from the queue;
   only an admin or sales manager can allow contact again.
4. **Permissions are enforced in the API.** Telecallers get "not found" for any lead that is not
   assigned to them (including unassigned ones), see only their own calls and follow-ups, and
   cannot assign or open the team list. Viewers are read-only. Only admins manage the team; admins
   and sales managers assign leads. Access is re-read from the database on every call.
5. **Assignment** is manual (single lead) or automatic (all unassigned, callable leads) by
   workload or round robin, using the same `pickAssignee` as new registrations. Each change is
   recorded in `CrmAssignment`, the assignee is notified, and open follow-ups move with the lead.
6. **History and audit.** Status changes (`CrmStatusHistory`), assignments, notes and calls are
   kept with who did them. Team changes, assignments and status changes also go to `CrmAuditLog`.
7. **Team access to the pages.** Middleware lets any signed-in user reach `/admin/telecrm`; the
   API decides what they may see. Non-admins get the CRM without the admin menu. The BFF proxy
   allows only the `admin/crm` paths.

## Consequences

- Adds five tables and one enum; the migration only creates objects, with a `rollback.sql`.
- Employees are added by email. If the person has no account, the admin gives their name and the
  account is created in the same transaction as the team record (so the CRM never treats them as a
  customer). They are emailed to sign in with a one-time code; no password is set.
- Leads can be handed to one employee in bulk, from the lead table: the ticked rows, or every lead in
  the current view (up to 500). Calls, notes and open follow-ups move with each lead; closed and
  do-not-contact leads are skipped; each change is recorded in the assignment history and audit log.
- Reports, Excel import and export, performance targets beyond the daily call figure, and call
  provider integration are still to come.
