# ADR-0016: Seller analytics and lead matching

- **Status:** Accepted. Replaces the category-wide daily digest from Phase 1c.
- **Date:** 2026-11-14
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Sellers need to see what their listing earns them: product views, company profile views, contact reveals and enquiries, per day, for the last 30 and 90 days, plus their top products.

Buy leads must reach the right sellers quickly. When a requirement goes live, sellers in its category are ranked by plan, city match and response rate. Paid plans get an instant email; the free plan gets a daily digest. The WhatsApp channel stays behind `WHATSAPP_ENABLED` and stays off.

## Decision

### Analytics: daily counters, written as events happen

- **Tables.**
  - `CompanyDailyStat` has one row per company per **Indian calendar day**, with `productViews`, `profileViews`, `contactReveals` and `enquiries`.
  - `ProductDailyStat` has one row per product per day, with `views` and `enquiries`, for "top products".
  - CHECK constraints keep every counter non-negative.
- **One atomic upsert per event** (`INSERT … ON CONFLICT DO UPDATE SET n = n + 1`), from `AnalyticsService.track`. There is no event log and no rollup job: 90 days × companies stays small, and charts read a handful of rows.
- **Tracking never breaks the action it records.** Errors are logged and swallowed.
- **What counts:**
  - **Product and profile views:** browser beacons (`POST /products/:id/views`, new `POST /companies/:slug/views`), sent through the BFF so a signed-in viewer is known.
    - Each visitor is counted once per 30 minutes (Redis `SET NX`).
    - The seller's own views are never counted.
    - Bots that do not run JavaScript are never counted.
  - **Contact reveals:** counted once per buyer, company and day, the same rule that logs the reveal as a lead.
  - **Enquiries:** marketplace and website enquiries. Contact reveals and buy-lead quotes have their own measures.
- **Report:** `GET /seller/analytics?days=30|90` returns:
  - a zero-filled daily series;
  - totals, and the same totals for the previous equal period;
  - the top 10 products by views, with enquiries;
  - the number of buy leads matched to the seller;
  - the response rate.
- **Retention:** rows are kept indefinitely for now. They are tiny; prune past 13 months if the table grows.

### Lead matching: match once, notify by plan

1. **Trigger.** A buy lead going live queues `leads.match` with job id `match-<requirementId>`. A lead goes live when:
   - it is posted by a verified buyer (status `OPEN` at once); or
   - an admin approves a pending guest lead.
2. **Candidates.** Approved, unblocked sellers with a live product in the lead's category or one of its subcategories, excluding the buyer's own company.
3. **Ranking** (`rankMatches`, pure and unit-tested):
   1. plan tier (Platinum, Gold, Silver, Free);
   2. same city, then same state;
   3. response rate, with unknown rates last;
   4. a stable per-lead shuffle, so sellers that are otherwise equal take turns.

   The top 50 are kept.

4. **Record.** One `LeadMatch` row per (lead, seller), with its rank, city match and channel. The unique pair makes a retry or re-approval harmless.
5. **Channel:**
   - **Paid sellers** (a running term on a priced plan) are emailed **instantly** through the `NotificationDispatcher`, with an in-app notice as well. The email links straight to the lead.
     - Each row is claimed (`notifiedAt` set) before sending, so concurrent runs never email twice.
     - A failed send moves the match to the digest.
     - Above 20 instant alerts per seller per day, further matches wait for the digest, so a busy category does not flood an inbox.
   - **Free sellers** go to the **daily digest** (`DIGEST_CRON`, 09:00 IST by default): one email per seller listing up to 10 pending matches.
     - Matches older than 7 days, or for closed leads, are dropped.
     - The digest invites free sellers to upgrade for instant alerts.
6. **Response rate.** Recomputed by the same daily job. It is the share of the seller's buyer enquiries from the last 90 days that the owner answered within 24 hours. Enquiries younger than 24 hours are left out until their window closes. It stays null with no data.
7. **Preferences and WhatsApp.** Everything goes through the dispatcher, so the seller's `BUY_LEAD_MATCH` email and in-app switches apply. WhatsApp remains a no-op while `WHATSAPP_ENABLED=false` (the default in every environment).

### UI

- **`/seller/analytics`:**
  - a 30/90-day range switch, and stat tiles with the change against the previous period (icon plus words, never colour alone);
  - matched leads and response rate;
  - one bar chart per metric (small multiples: one y-axis each, single brand-green series validated against the surface), with hover or keyboard tooltips;
  - a "show the numbers as a table" view and a flat top-products table.
- **Elsewhere:** an "Analytics" item in the seller sidebar. `/pricing` lists instant versus daily lead alerts.

## Consequences

- **Counters are not reprocessable.** Changing a counting rule only affects future days.
- **Views need JavaScript and the BFF.** The API does not count server-rendered pages, so the counts are conservative.
- **Matching is a point in time.** It happens once, when a lead goes live. Sellers who join the category later still see the lead on `/buy-leads` and in `/seller/leads`, but are not emailed about it.
- **Instant alerts are immediate,** subject to worker queue latency (seconds).
