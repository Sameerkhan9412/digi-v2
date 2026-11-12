# ADR-0009: Leads, quotations, messaging, notifications and media

- **Status:** Accepted
- **Date:** 2026-11-10
- **Hat:** System architect + Software engineer

## Context

Phase 1c builds the core loop: a buyer enquires or posts a requirement, sellers receive it as a lead, reply with a quotation, and the conversation continues on the platform. The same API serves web and Android, so retries on flaky mobile networks must be safe. Background work goes to the worker.

## Decision

### One conversation model

- **A thread is an `Enquiry`.** Its source records how it started: `MARKETPLACE` (Get Best Price), `WEBSITE` (seller sites, Phase 4), `BUY_LEAD` (a seller quoting on a requirement) or `CONTACT_REVEAL` (a buyer viewed the seller's contact details). `Message.kind` is `TEXT`, `QUOTATION` (links `quotationId`) or `SYSTEM` (accepted/declined, contact viewed).
- **Participants** are the buyer (`buyerId`) and the selling company (`companyId` from the access token). Anyone else gets **404 `THREAD_NOT_FOUND`**, not 403, so thread ids cannot be probed.
- **Unread** means `readAt IS NULL`, not `SYSTEM`, and not sent by me. That works for a two-party thread, and opening a page of messages marks the other side's messages read.
- **Guests** may enquire or post requirements. When they later sign in with the same _verified_ email, `GuestClaimService` attaches those records (and their own guest messages) to the account, lazily, on buyer-facing reads.

### Leads

- **Enquiries:** product or company target, honeypot field, per-IP throttle, a daily cap per buyer (30), and no enquiring to your own company. Signed-in buyers always use their verified email. The seller is notified (`ENQUIRY_NEW`). The pipeline is New → Contacted (set automatically on the seller's first reply) → Quoted → Won / Lost.
- **Requirements:** `OPEN` immediately when posted by a signed-in buyer with a verified email; `PENDING` for guests (moderated in Phase 2). Attachments must be the poster's own uploads.
- **Unlocks:** free, at most 25 per company per day, idempotent per lead. Paid credits replace the cap in Phase 3. Contact details and attachments are returned only to unlocking companies and the owner.
- **Seller leads** match open requirements to the categories the company sells in, including the parent categories.
- **Contact reveal** (`POST /companies/:slug/contact`, signed-in only) returns full contacts and logs at most one `CONTACT_REVEAL` lead per buyer per company per day.

### Quotations

- The server computes every amount in **paise** (line amount, subtotal, GST, total); clients send only quantities, unit prices and GST %. `validTill` is a calendar date in IST and must not be in the past.
- A quotation on a buy lead opens (or reuses) one `BUY_LEAD` thread per company and requirement, so the buyer can negotiate.
- Creation is a single transaction: the quotation, the `QUOTATION` message and the enquiry moving to `QUOTED` are written together.
- Only the buyer can accept or reject, exactly once (a conditional update stops races), and never after expiry. Acceptance moves the thread to `WON`. Both outcomes post a `SYSTEM` message and notify the seller.

### Idempotency

`POST /enquiries`, `/requirements` and `/quotations` accept an `Idempotency-Key` header (8–100 characters). The first request takes a Redis lock (60 s) and stores its result for 24 h per caller (user id, or IP for guests). A retry with the same key and body replays the stored result (header `idempotent-replayed: true`). The same key with a different body returns **422 `IDEMPOTENCY_KEY_REUSED`**, and a request still in flight returns **409 `IDEMPOTENCY_IN_PROGRESS`**. Failures release the key.

### Notifications

- The API's `NotificationService` only **enqueues** a `notification.dispatch` job (`NotificationJob`: what to say, and to whom: a user id, or an email for guests). A failed enqueue is logged and never fails the business action. A transactional outbox can come in Phase 2 if lost notifications ever matter.
- The **worker** decides how to deliver, per channel:
  - **in-app:** a `Notification` row, read by `GET /notifications`;
  - **email:** a generic branded template;
  - **push:** a no-op until the Android app ships (Phase 6);
  - **WhatsApp:** a no-op while `WHATSAPP_ENABLED=false`.
- Per-type preferences (`NotificationPreference`) can switch channels off; `ACCOUNT` and `SYSTEM` notifications are always sent. Blocked users receive nothing.
- Retries don't duplicate the in-app row.
- New-message notifications are throttled to one per recipient per thread every 10 minutes.
- **Daily buy-lead digest:** a BullMQ job scheduler (`DIGEST_CRON`, 09:00 IST by default) matches the last 24 h of open leads to approved sellers by category. One notification per seller, at most 10 leads listed, and never the seller's own requirements. Exactly one run happens per day across worker replicas.
- The worker now reads the database. The schema stays in `apps/api/prisma`; the worker generates the same Prisma client from it, and the worker Docker image copies the schema in to generate.

### Media

`POST /media/sign` returns a Cloudinary signature for a direct upload into a folder owned by the caller:

- `{root}/companies/{companyId}/products|profile` for sellers;
- `{root}/users/{userId}/avatar|attachments` for everyone.

`root` defaults to `digimart360/{APP_ENV}`. Because ownership is the folder prefix, deletes (`DELETE /media/:publicId`, queued to the worker) and attachment checks need no extra table. Signing uses SHA-1 over sorted parameters, which a unit test checks against Cloudinary's published example, in `@digimart/shared/server` so it never reaches browser bundles. No Cloudinary SDK is used.

## Consequences

- The web "Messages" inbox, seller lead pipeline and buyer quote comparison can be built entirely on `/threads`, `/seller/enquiries`, `/buyer/quotations?requirementId=` and `/notifications`.
- Real-time chat (Phase 5) adds a WebSocket gateway over the same tables. Message ordering and read state already exist.
- The worker depends on PostgreSQL, so `/ready` checks it. Probes have 2 s deadlines because BullMQ connections queue commands while Redis is down.
