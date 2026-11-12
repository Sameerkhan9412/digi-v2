# ADR-0012: Admin back office (moderation, CMS, users)

- **Status:** Accepted
- **Date:** 2026-11-11
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Phase 2 must let admins run the platform without touching the database. That means:

- approving, rejecting and suspending sellers, and granting the Verified and GST badges;
- moderating products, buy leads and reviews;
- editing the category tree, the homepage content, the static pages and the help-centre FAQs;
- blocking users and changing their roles.

Admin power is the most sensitive surface of the product. Every rule must hold for every client: today the web panel, later possibly an internal tool or the Android app.

## Decision

### 1. One `admin` module, guarded twice

- All routes live under `/api/v1/admin/*` in one NestJS module, with one controller per area: dashboard and activity, companies, products, categories, homepage CMS, pages and FAQs, leads and reviews, users.
- **First guard:** `@Roles('ADMIN')` checks the role in the access token.
- **Second guard:** `AdminGuard` re-reads `role` and `isBlocked` from PostgreSQL on every admin call. A demoted or blocked admin loses access at once, instead of keeping their 15-minute token.
  - The cost is one primary-key lookup per admin request, which is negligible at admin traffic.
- **Boundary exception.** The module writes moderation fields on other modules' tables directly (company status, product status, `review.isHidden`, requirement status). This is a deliberate exception to ADR-0002's "modules own their tables": a back office is cross-cutting by nature. Side effects still go through the owning services:
  - `CmsService.invalidateHome` and `CategoriesService.invalidate` for caches;
  - `NotificationService` for emails and in-app notices;
  - `MediaService` for Cloudinary cleanup;
  - `TokenService` for revoking sessions.

### 2. Moderation is a state machine, with reasons

The pure functions in `admin-rules.ts` define the allowed transitions and are unit-tested. Anything else returns **409 `INVALID_STATUS_TRANSITION`**.

| Record   | Transitions                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Company  | approve: PENDING / REJECTED / SUSPENDED → APPROVED · reject: PENDING → REJECTED · suspend: APPROVED → SUSPENDED                                |
| Product  | approve: PENDING / REJECTED → ACTIVE (clears `rejectionReason`) · reject: PENDING / ACTIVE → REJECTED (also unfeatures). Drafts are untouched. |
| Buy lead | approve: PENDING → OPEN · close: OPEN → CLOSED · spam: PENDING / OPEN / CLOSED → SPAM · reopen: CLOSED / SPAM → OPEN                           |
| Review   | hide / restore (`isHidden`); ratings are computed live, so a hidden review stops counting at once                                              |

- **Reasons.** Rejecting or suspending a company, and rejecting a product, require a reason of at least 5 characters. The seller sees it (`Company.statusReason`, `Product.rejectionReason`) and is notified by email and in-app.
- **Rejected sellers re-enter the queue.** When a rejected seller edits their profile, the company goes back to PENDING.
- **Badges.** Verified (`verifiedAt` is recorded), GST-verified (needs a GSTIN: `GSTIN_REQUIRED`) and Premium are separate switches.
- **Approved guest buy leads.** The buyer, or the guest by email, is told the lead is live.

### 3. Every admin write is audited

- `AdminAuditLog` is an append-only table. Each row records the actor, a stable action name (`company.approve`, `user.block`), the entity type and id, a one-line summary, and metadata such as the reason and the before and after status.
- It is written **in the same transaction** as the change, so the log never disagrees with the data.
- The dashboard shows the last 10 entries. `/admin/activity` filters by record type or by a single record. Each seller and user has a History link.
- The first-admin CLI writes a row too, with a null actor ("Command line").

### 4. Blocking takes effect immediately

Access tokens are stateless and last up to 15 minutes. Blocking a user does three things:

1. sets `isBlocked` and `blockedReason`;
2. revokes every refresh token;
3. writes a Redis marker, `auth:blocked:<userId>`, which lives longer than any token issued before it.

- The global `JwtAuthGuard` checks the marker on every authenticated request (one `EXISTS`) and answers **403 `ACCOUNT_BLOCKED`**.
- If Redis is down, the check fails open. The refresh tokens are already revoked, so the worst case is the old 15-minute window.
- Unblocking removes the marker.
- Blocking can also suspend the user's company in the same transaction, so its listings leave the marketplace.

### 5. Role rules

- **No self-changes.** Admins cannot change their own role or block themselves (`ADMIN_SELF_ACTION`). There is therefore always at least one admin, and nobody locks themselves out.
- **SELLER needs a company**, because the token carries `companyId`. Sellers are made by onboarding, not by an admin switch.
- **Company owners cannot become BUYER.** Suspend the company instead; this keeps every company tied to an owner who holds the seller role (`ROLE_CHANGE_NOT_ALLOWED`).
- **When role changes apply.** At the user's next token refresh (at most 15 minutes), because refresh reads the role from the database. Losing admin access is immediate (§1).

### 6. Content management

- **Categories.** The tree stays **two levels** deep: a parent must be top-level, and a category with subcategories stays top-level. These are the levels the marketplace, the breadcrumbs and the seller picker are built for.
  - A category with products cannot become a parent.
  - Only empty categories can be deleted (`CATEGORY_IN_USE`); otherwise hide it with `isActive`.
  - Slugs are generated from the name and can be edited (`SLUG_TAKEN` on clashes). The UI warns that old links break.
  - Reordering sends the full sibling list, stored as sortOrder 10, 20, 30…
- **Homepage.** Banners, premium brands, testimonials and trust stats each have list, create, update, delete and reorder endpoints with explicit routes. NestJS 11 runs on Express 5, which has no regex route parameters, and explicit routes also keep each `operationId` unique for the generated clients. Featured products are a flag on products; trending categories are a flag on categories.
- **Static pages** keep their fixed slugs (about, contact, terms, privacy, grievance), because each has a route in the web app. Admins edit the title, the Markdown body, the search description and published or hidden.
  - The Markdown subset is rendered to React elements, never HTML, so no sanitiser is needed. The editor previews with the same component.
- **Help FAQs** are a new `FaqItem` table (audience BUYER, SELLER or GENERAL) served publicly at `GET /faqs` and rendered on `/help`, with `FAQPage` JSON-LD.
- **Admin uploads** use a new media purpose, `cms`, allowed for ADMIN only. Files go to `<root>/cms/<yyyy-mm>/`, a folder any admin may reuse.
  - New images must come from that folder (`MediaService.isCmsUpload`). Unchanged URLs, such as seed images, may stay.
  - Replaced and deleted images are cleaned up through the worker, as for sellers.

### 7. Changes are visible at once

- Every admin write clears the cached homepage and category tree in Redis.
- In the web app, the BFF proxy (ADR-0011) calls `revalidateTag` for the affected Next.js cache tags after a successful admin write. The path → tags map is `adminRevalidationTags`, which is unit-tested.
- Public pages therefore update immediately instead of after their 1–5 minute cache.

### 8. Creating the first admin

There is no sign-up path to ADMIN.

- **Development:** the seed creates `admin@digimart360.example`.
- **Every other environment:** run `pnpm admin:create --email <inbox> [--name …]`, or `node dist/cli/create-admin.js --email …` inside the API image. It promotes an existing account or creates one.
- The admin then signs in with an email code like everyone else, so the address must be a real, monitored inbox.
- Re-running is safe. A blocked account is promoted only with `--unblock`.

### 9. Panel UX

- `/admin` reuses the dashboard shell: sidebar, plus a drawer on mobile.
- Dense lists are **flat tables** with dividers, as the design system requires. Status filters are real links, so views are shareable and work without JavaScript.
- Queues default to oldest first, so the approval queues are first come, first served.
- Actions that need a reason open a dialog.
- Badges and show/hide switches save immediately.
- Reorder uses arrow buttons, which work by keyboard.

## Consequences

- The Phase 2 "done when" admin half is met: an admin runs the homepage, the catalogue structure and moderation without touching the database.
- Two admin requests per action: the token check, then one database lookup. Acceptable at admin volumes.
- **Buy-lead digest gap.** Guest buy leads approved more than a day after posting miss the daily digest window, which is based on `createdAt`. They still appear in `/buy-leads` and in sellers' matched leads. A `publishedAt` column fixes this if it matters (open item).
- The audit log grows without bound. Archiving or partitioning by month is a Phase 5 concern; at the expected volume (hundreds of rows a day) it is not urgent.
- Deployment, monitoring and backups (the other half of Phase 2) are separate work and get their own ADR updates (ADR-0005).
