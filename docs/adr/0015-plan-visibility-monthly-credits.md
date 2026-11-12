# ADR-0015: Plan visibility (tiers, featuring, search boost, badges) and monthly credits

- **Status:** Accepted. Amends ADR-0014 on when plan credits are granted.
- **Date:** 2026-11-13
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Paid plans must be visible to buyers:

- Gold and above appear in homepage **Featured Products** and rank higher in search;
- **Premium Brands** shows Platinum sellers;
- product and company cards show **Silver, Gold or Platinum badges**.

Separately, plan lead credits now arrive **monthly**, added by a worker job. Before this, ADR-0014 granted the whole year's credits up front.

Unlocking a buy lead still costs one credit. The cost is shown before confirming, and the same lead is never charged twice. That last rule already holds: there is a unique `(lead, company)` unlock, and the unlock and the debit are one transaction.

## Decision

### Tiers

- `Plan.tier` is admin-editable: 0 none, 1 Silver, 2 Gold, 3 Platinum. It drives benefits and the badge colour. The badge text is the plan's own name.
- **Copied onto the company.** The tier of the plan in force, and its name, live on `Company.planTier` / `planName`. Search, the homepage and cards read them without joining subscriptions.
- **Kept in sync** on every plan change:
  - payment fulfilment and refunds (`EntitlementsService.syncCompanyPlan`, in the same transaction);
  - renewals starting and terms ending (the daily worker job);
  - an admin editing a plan's tier, name or premium flag (every current subscriber is updated).
- **Thresholds** live in `VISIBILITY_RULES` (`@digimart/shared`): Featured needs Gold (tier 2 or more); Premium Brands needs Platinum (tier 3).

### Visibility

- **Search boost.** The text relevance score is multiplied by the tier factor: Gold ×1.3, Platinum ×1.5, Silver and free ×1.
  - A clearly better match still ranks first; the boost decides near-ties.
  - With no search text, featured products come first, then Gold+ sellers, then the rest.
  - Company search works the same way.
- **Featured Products** (homepage) includes:
  - products featured by an admin or chosen by the seller (plan slots);
  - live products of every Gold+ seller, whether or not they chose any.

  Ordering and fairness:
  - At most **2 per seller**, so a large catalogue cannot fill the carousel.
  - Order is featured first, then tier, then a **daily rotation** (`md5(id || date)`), so every eligible seller is seen over the week instead of the same 12 products for ever.

- **Premium Brands** shows Platinum sellers with a logo first, linked to their profile, then the admin-curated logos, up to 24.
- **Badges.** `PlanBadge` in the UI kit has Silver (navy on surface, 10.3:1), Gold (navy on warning, 5.6:1) and Platinum (white on navy, 12.1:1), all AA and tested. Each has an icon plus text, never colour alone. A plan badge replaces the generic Premium badge on cards, the product page's seller card and the company header.
- **Homepage cache.** The Redis homepage is cleared on every fulfilment and refund, and by the daily job when it changes a tier.

### Monthly plan credits

- **Instalments.** A term's credits are split into instalments, 12 for a year (`creditInstalments`). Any remainder goes to the first months, so 100 a year is 9, 9, 9, 9, 8, …
- **Due dates.** Instalment `n` is due on the term start plus `n − 1` calendar months, clamped to the month's end (`instalmentDueAt`).
- **Who grants what:**
  - **Month 1:** at payment.
  - **Renewals:** start receiving credits when they begin.
  - **The rest:** the daily billing job (`BILLING_CRON`, 07:00 IST) grants every due instalment of every running term, catching up missed months.
- **Never twice.** `(subscriptionId, instalment)` is unique, so the API and the worker can never grant the same month twice. The worker ignores the duplicate-key error.
- **Expiry.** Each instalment expires at the **end of the term**, not the end of the month. "Plan credits expire with the plan" (ADR-0014) still holds, and a quiet month does not cost the seller anything.
- **Upgrades and refunds** still remove the old term's unspent credits.
- **Legacy grants.** Lump-sum grants made before this change are marked `instalment = 0`, meaning "whole term granted up front"; the job never adds instalments to those terms.
- **What sellers see:** the billing summary shows the next instalment ("+75 on 12 Dec"), as does the seller overview. `/pricing` says "75 lead credits every month (900 a year)".

### Unlock confirmation

The buy-lead page now asks before spending:

- the cost (1 credit) and the balance afterwards, with "charged once: opening this lead again is free";
- with no credits, the button is disabled and links to credit packs.

## Consequences

- **Timing.** An instalment can arrive up to a day after its due time (the job runs daily); the summary shows the date.
- **Drift.** `planTier` and `planName` are denormalised. Every term change goes through the sync points above, and the daily job re-applies the plan for every company whose term started or ended. An hourly job would tighten this if needed.
- **Feed quality.** Gold+ products enter Featured Products without the seller choosing them. Moderation still applies: only live products of approved sellers appear.
