# ADR-0014: Payments, plans, lead credits and GST invoices

- **Status:** Accepted. Plan credits are now granted monthly: see [ADR-0015](0015-plan-visibility-monthly-credits.md).
- **Date:** 2026-11-12
- **Hat:** System architect + Software engineer + DevOps engineer

## Context

Phase 3 monetises the marketplace:

- annual membership plans (Free, Silver, Gold, Platinum) and one-time lead-credit packs;
- payment through Razorpay, one-time only with no auto-renewal for now;
- GST invoices;
- plan expiry with reminders;
- limits enforced by the API;
- admin tools for plans, payments, refunds and manual credits.

Money code has to be correct under retries, double clicks, late webhooks and refunds, and it has to satisfy Indian GST rules.

## Decision

### Model

| Table                | Purpose                                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `Plan`, `CreditPack` | What can be bought. Admin-editable; `code` never changes. Prices in integer **paise**, excluding GST.                         |
| `Subscription`       | One paid term: SCHEDULED (a renewal) → ACTIVE → EXPIRED, or UPGRADED or REFUNDED. No row means the free plan.                 |
| `Payment`            | One Razorpay order and its outcome, with the order-time snapshot: price, upgrade credit, GST, and the buyer's GST details.    |
| `Refund`             | One per refund, matched to Razorpay's refund id.                                                                              |
| `PaymentEvent`       | Every accepted webhook delivery, keyed by `x-razorpay-event-id`. A redelivery is a no-op.                                     |
| `Invoice`            | GST tax invoice or credit note: an immutable snapshot of both parties, lines and tax split.                                   |
| `InvoiceSequence`    | Gap-free numbering per document type and financial year (`DM/2026-27/00042`, `CN/…`).                                         |
| `CreditTransaction`  | The credit ledger. Grants are **lots**, each with `remaining` and an optional expiry; debits point at the lot they drew from. |

Database `CHECK` constraints back up the application's rules: no negative balances or amounts, and refunds never exceed the payment.

### The plan in force is decided by dates, not by a job

`EntitlementsService.current()` returns the term whose `startsAt ≤ now < endsAt`, otherwise the free plan. Limits therefore change the instant a term ends, even if the daily job runs late. The worker's daily job only applies the side effects.

**Enforced in the API:**

- **Products.** Creating or duplicating a product counts every product, drafts included. Publishing counts live products.
- **Featured slots.** A seller can feature only as many live products on the homepage as the plan allows.
- **Credits.** Unlocking a buy lead costs 1 credit (`402 INSUFFICIENT_CREDITS`); re-opening an unlocked lead is free. The unlock and the debit are one transaction. The old free daily allowance is gone; a 200-a-day anti-abuse cap remains.

**Spending order.** Credits are spent from the lot that expires soonest: plan credits first, then pack credits, which never expire. The lot row is locked (`UPDATE … WHERE id = (SELECT … FOR UPDATE)`), with a retry for the empty result that READ COMMITTED can return when a competing spend drains the lot.

### Buying: one quote function everywhere

`quotePlan` in `@digimart/shared` is used by the API to create orders. The web checkout shows the same numbers.

| Situation                           | Result                                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No paid plan                        | New term from payment time.                                                                                                                                                     |
| Same plan                           | **Renewal**: starts at the current end, so nothing is lost by renewing early. Reminders stop.                                                                                   |
| Higher-priced plan                  | **Upgrade**: starts now. Unused whole days of the current term are credited (pro rata on its list price). The old plan's unspent credits expire and the new plan's are granted. |
| Lower-priced plan while a term runs | Refused (`PLAN_DOWNGRADE_NOT_ALLOWED`). Buy it after the term ends.                                                                                                             |

**GST.** 18%, split as CGST + SGST 9% + 9% when the buyer is in our state, otherwise IGST 18%. Each component is rounded half-up to the paisa.

- **Our state** comes from the first two digits of `INVOICE_GSTIN`.
- **The buyer's state** comes from their GSTIN, otherwise from the company's state name.
- **Unknown state:** the order is refused with `BILLING_ADDRESS_INVALID`, because an invoice must name a place of supply.

### Razorpay: verify everything, trust only Razorpay

1. **Create the order.** `POST /payments/orders` creates a Razorpay Order for the GST-inclusive amount, with our payment id as the receipt and in the notes, and stores the `Payment` with its snapshot.
2. **Checkout callback.** Checkout's success handler posts to `POST /payments/:id/verify`. The HMAC signature of `order_id|payment_id` is checked in constant time and recorded, **but nothing is granted on it**: a browser can be replayed, and a signature does not prove capture.
3. **Fulfilment** happens only when Razorpay itself says the payment is captured, in one of two ways:
   - **Webhook (primary).** The signature is checked over the **raw body** (Nest `rawBody: true`).
     - Events handled: `payment.captured`, `order.paid`, `payment.authorized` (captured on the spot), `payment.failed`, `refund.processed` and `refund.failed`.
     - Unknown events and orders are acknowledged; unexpected errors return 500 so Razorpay retries for 24 hours.
   - **Fallback.** If the checkout page is still waiting 10 seconds after Checkout returned, `GET /payments/:id` asks Razorpay's API directly. A Redis lock limits this to once every 10 seconds per payment.
4. **Exactly-once fulfilment.** Both paths call `applyPayment`. It checks the order, amount and currency (a mismatch is logged to Sentry and never fulfilled), then runs **one transaction** guarded by a conditional `CREATED|FAILED → PAID` update:
   - create the subscription and grant its credits, or grant the pack credits;
   - set the premium badge;
   - issue the numbered invoice.

   Whatever the order of deliveries, only one transaction wins.

5. **After commit.** The worker emails the invoice PDF (job id `invoice-<id>`, so it is queued once) and an in-app notice appears.

No Razorpay SDK: Orders, Payments and Refunds are five HTTPS calls. The client is an injectable class, so the end-to-end tests run against an in-memory Razorpay that uses real HMACs.

### Invoices and credit notes

- **Rendering.** `renderInvoicePdf` (pdfkit, approved dependency) in `@digimart/shared/server` renders from the stored snapshot, so the API (download) and the worker (email) produce the same document every time.
- **Contents:**
  - GSTINs of both parties (or "Unregistered" for the buyer);
  - place of supply;
  - SAC (`INVOICE_SAC`, default 998365; **confirm with a chartered accountant**);
  - the upgrade credit as a "less" line;
  - the tax split;
  - the amount in words.
- **Font.** Built-in Helvetica, so amounts are printed "Rs." (the ₹ sign is not in the standard PDF fonts).
- **Numbering.** One counter row per type and financial year, incremented with `INSERT … ON CONFLICT DO UPDATE … RETURNING` inside the fulfilment transaction. A rollback returns the number, so there are no gaps.
- **Staging** uses the prefixes `STG` and `STGC`, so its documents never look like real invoices.
- **Refunds** issue a **credit note**: the refunded amount split back into taxable value and tax in the original invoice's proportion, referencing the original invoice number.

### Refunds (admin)

- **Requesting.** `POST /admin/payments/:id/refund` creates a `Refund` row, then calls Razorpay (`receipt` = our refund id).
- **Processing.** The refund is applied when Razorpay reports it processed (at once or by webhook), through a conditional `PENDING → PROCESSED` update.
  - Refunds made in the Razorpay dashboard are picked up from the webhook too.
- **What a refund takes back:**
  - **Full refund:** the plan term ends and its unspent credits are removed, or the pack's unspent credits are removed. Credits already spent stay spent; the balance never goes negative.
  - **Partial refund:** goodwill only; nothing is revoked.

### Expiry and reminders (worker, daily at `BILLING_CRON`, 07:00 IST)

1. Scheduled renewals whose start has come become ACTIVE.
2. Ended terms become EXPIRED.
3. A company that is back on Free has its premium badge removed and its extra featured products unfeatured. Live products above the free limit go to **drafts**, the most recently published first. Nothing is deleted; republishing works after renewal.
4. Reminders go out 15, 7 and 1 days before the end, unless a renewal is already paid. Only the most urgent unsent reminder is sent. It is recorded _before_ sending, so a crash means at worst one missed email and never a duplicate.
5. Expired plan-credit lots are written off with `EXPIRY` entries.

Billing emails are mandatory (type `BILLING`), like account emails.

### Admin

- **Plans and packs:** create and edit. The free plan stays free and on sale.
- **Payments:** a list with search by company or Razorpay id, and a detail page with the breakdown, invoices, refunds and webhook history.
- **Refunds** and **credit grants or debits**, with a reason.
- **Dashboard:** revenue for the last 30 days, net of refunds.
- **Audit log:** every write is recorded (ADR-0012).

## Consequences

- **No auto-renewal.** Sellers renew by hand after the reminders. Razorpay Subscriptions (mandates) can replace one-time orders later without changing the entitlement model, because a renewal is just another term.
- **Shorter Checkout.** Fulfilment needs the webhook (or the fallback). Production and staging must have the webhook configured (runbook). Local development without a public URL relies on the fallback.
- **Prices and the free plan.** Prices are stored excluding GST. Changing a plan's price affects new purchases only; changing its limits affects current subscribers at once. This is deliberate, and stated in the admin UI.
- **GST compliance still to do:**
  - e-invoicing (IRN and QR code) becomes mandatory once turnover crosses the government threshold;
  - the SAC must be confirmed with an accountant.
