# ADR-0010: Seller workspace (onboarding, own catalogue) and saved items

- **Status:** Accepted
- **Date:** 2026-11-10
- **Hat:** System architect + Software engineer

## Context

The Phase 1c dashboards need the API to turn a buyer into a seller, let the seller manage a company profile and catalogue with Cloudinary images, show a dashboard overview, and let buyers save products and suppliers. Moderation (company approval, product rejection) belongs to the admin panel in Phase 2, but the rules it relies on must exist now.

## Decision

### Onboarding switches the role and the token in one call

- `POST /seller/company` is open to any signed-in user, one company per account (**409 `COMPANY_ALREADY_EXISTS`**). It creates the company and promotes the user to `SELLER` (an `ADMIN` keeps the admin role) in one transaction.
- The access token carries `role` and `companyId`, so the response includes a **fresh access token**. Clients use seller endpoints immediately, without a 15-minute wait or an extra refresh; the refresh token is unchanged, and later refreshes read the role from the database anyway.
- The business email, phone and contact person default to the account's details. The slug is `name`, then `name-city`, then a random suffix; it never changes, so profile URLs stay stable.

### Moderation model

- **Companies start `PENDING`.** Every seller tool works at once (products, enquiries, buy leads, quotations), but the company and its products appear in the marketplace only once an admin approves it (Phase 2). Public queries already require `company.status = APPROVED`.
- **Products are post-moderated.** "Publish" makes a product `ACTIVE` right away (visible as soon as the company is approved), and admins can reject it later. A product with a `rejectionReason`, or one already `PENDING`, goes back to `PENDING` on publish instead, so unpublishing and republishing cannot bypass a rejection. Only an admin approval clears the reason.
- **GST badge.** Changing the GSTIN resets `gstVerified`.

### Catalogue editing

- Products may only use **subcategories** (active leaves of the tree; `CATEGORY_NOT_SELECTABLE` otherwise). `GET /seller/categories` returns them flat, with each category's `specTemplate` for suggested specification rows.
- **Lists replace, not merge.** `images` (max 10, ordered, first is the cover) and `specs` (max 30, unique labels) replace the whole list when sent. This makes drag-to-reorder and row removal one request.
- **Image ownership.** New images must be the caller's own uploads (`MediaService.isOwnedUpload`), and the URL must actually contain the claimed public id. Images already on the product, including seeded ones, may stay.
- **Cleanup.** Removed, replaced or deleted images are queued for deletion in the worker, but only when no other product still uses them (duplicates share images) and only inside this environment's Cloudinary root folder. Replaced logos and banners are cleaned up the same way, with the public id read from the URL. Cleanup is best-effort and never fails the request.
- **Limits.** At most 1,000 products per company for now (`PRODUCT_LIMIT_REACHED`); plan-based limits arrive in Phase 3. Deleting a product keeps enquiry history (`productId` becomes null).

### Overview and saved items

- `GET /seller/overview` returns counts per product status, views, enquiries this month (IST calendar month), unread enquiries, open buy leads in the company's categories, quotes sent and accepted, rating, profile completeness and the five latest enquiries. One request serves the dashboard home on web and Android.
- **Profile completeness** is a weighted list in `@digimart/shared` (`profileCompleteness`), so the web form can preview the meter while the seller types and the API reports the same number.
- **Saved items.**
  - `PUT` and `DELETE /users/me/saved/{products|companies}/:id` are idempotent.
  - `GET /users/me/saved?type=` lists only items that are still public.
  - `GET /users/me/saved/ids` returns every saved id (capped at 500 items), so clients render "saved" hearts without per-card requests and public pages stay cacheable.

## Consequences

- The seller onboarding wizard, product form, seller dashboard home and buyer "Saved" tab can be built without further API work.
- Phase 2's admin panel only needs to flip `Company.status` and `Product.status` / `rejectionReason`; the rules above already apply.
- Pending sellers can unlock buy leads and quote. If that is abused before approval is fast enough, gate unlocks on `APPROVED` with a single check in `RequirementsService.unlock`.
