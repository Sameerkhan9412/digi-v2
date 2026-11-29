# ADR-0028: Smart TeleCRM inside the admin panel

- Status: Accepted (foundation built; screens and calling follow in later pull requests)
- Date: 2026-12-01
- Roles: system architect, software engineer, database architect

## Context

The business wants a telecalling CRM that lives inside Digimart 360, not a separate product. Every
new registration should become a scored lead, customer activity should raise or lower that score,
and telecallers should see who to call first and why. It must reuse the existing users, companies,
products, enquiries, requirements, payments and subscriptions, and it must never be able to break
registration, uploads, enquiries or payments.

## Decision

1. **Same stack, same database.** CRM tables are added beside the marketplace tables
   (`Crm*` models) and point at the existing `User` id as the customer id. One lead per customer,
   enforced by a unique `userId`, so a retried registration cannot create a second lead.
2. **Events are collected from real data, not hooked into workflows.** A worker job reads the
   marketplace tables (users, companies, products, enquiries, requirements, payments,
   subscriptions) and records each fact once in `CrmEvent`, keyed by a unique `eventKey` such as
   `enquiry.submitted:<id>`. This is the outbox equivalent: a CRM bug or outage cannot fail a
   customer action, and a missed run is caught up on the next one. Facts that are not stored
   anywhere (sign-ins) are written to `CrmEvent` by the API in a try/catch. Revenue and
   conversion come only from `Payment.status = PAID`, which the backend sets from verified
   Razorpay events.
3. **Scoring is a pure function over saved entries.** Rules, thresholds and tag logic live in
   `packages/shared/src/crm.ts` (so the worker and the admin screens agree). The score is the sum
   of `CrmScoreEntry` rows inside a rolling window (30 days by default), never below zero. Each
   rule has a window cap, so repeated activity stops scoring but is still shown on the timeline.
   Inactivity deductions are applied once per quiet period by the daily run. Every change keeps
   its reason. Defaults come from the business brief; admins override them in `CrmScoringRule`
   and `CrmSetting`.
4. **Temperature is separate from status.** Temperature (Unscored, Cold, Warm, Hot, Super Hot)
   comes from the score; `CrmLeadStatus` (New, Contacted, Converted, Lost, Do not contact, ...)
   is set by people and by a verified purchase.
5. **Existing customers are synced without scores.** The historical sync replays existing rows
   flagged `historical`: leads are created with no score entries, no assignment and no alerts.
   Nothing is invented about the past.
6. **Staff roles are a separate table.** `CrmStaff` links a user to Sales Manager, Telecaller or
   Viewer. The `Role` enum, tokens and every existing guard stay as they are. ADMIN keeps full
   access. Permission checks happen in the API (later pull requests).
7. **Assignment** picks an available telecaller by fewest open leads (default) or by longest wait
   (round robin). Leads stay unassigned, and admins and managers are alerted, while nobody is
   available.
8. **Alerts reuse the existing `Notification` table** and the bell in the admin panel.
9. **Off by default.** The worker only runs CRM jobs when `CRM_ENABLED=true`. Deploying the code
   and migration changes nothing visible; switching it on is a separate, approved step.

## Consequences

- Adds nine tables and seven enums; the migration only creates objects, and
  `rollback.sql` in the migration folder removes them.
- Facts reach the CRM within one tick (30 seconds by default), not instantly.
- Product searches, product views and membership-page views are not stored by the platform
  today. They need a small authenticated tracking endpoint, planned with the dashboard pull
  request, and only for customers who are signed in.
- Mobile verification and callback requests do not exist as features yet; their rules are in
  place and wait for the feature.
- Calls, follow-up screens, staff management, reports, Excel import and the admin screens follow
  in separate pull requests. Promotional calling and WhatsApp need a review of Indian telemarketing
  (TRAI/DND) and data-protection rules before they are switched on.
