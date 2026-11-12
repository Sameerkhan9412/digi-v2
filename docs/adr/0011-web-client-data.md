# ADR-0011: Client-side data in the web app (BFF proxy + TanStack Query)

- **Status:** Accepted
- **Date:** 2026-11-10
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Until Phase 1b every page was server-rendered from the API, and the only browser-side writes were sign-in, profile and reviews, each with a dedicated route handler. Phase 1c adds many interactive, per-user features: the enquiry modal, contact reveal, saved hearts, the notification bell and unread badges, live message threads, quote decisions and file uploads.

Tokens live in httpOnly cookies (ADR-0004), so browser JavaScript cannot call the API with them. Writing one route handler per endpoint would mean dozens of near-identical files.

## Decision

1. **One authenticated BFF proxy.** `app/api/bff/[...path]` receives `/api/bff/api/v1/<resource>` on our own origin, attaches `Authorization: Bearer` from the access cookie (which middleware has already refreshed), and forwards to the API.
   - **Allow-list** (`lib/auth/proxy-rules.ts`, unit-tested). Only listed resource paths and methods pass: threads, notifications, saved items, enquiries, requirements, contact reveal, buyer lists, quotations, buy-lead unlock, media signing, the seller workspace and (Phase 2) `admin/*`. **`/auth/*` is never proxied**, because those responses carry tokens.
   - After a successful admin write, the proxy revalidates the affected Next.js cache tags (ADR-0012 §7).
   - **CSRF.** Every non-GET request must come from our own `Origin`, on top of `SameSite=Lax`.
   - **Limits.** JSON bodies only, at most 64 KB. A 10 s upstream timeout. Only `content-type`, `idempotent-replayed` and `x-request-id` are passed back, and never `set-cookie`.
   - The API still enforces authentication, roles and ownership on every call. The proxy only carries the token.
2. **The typed client works unchanged in the browser.** `clientApi = createApiClient({ baseUrl: '/api/bff' })` uses the same generated OpenAPI types as the server, so `clientApi.POST('/api/v1/enquiries', …)` is checked at compile time. `unwrap()` turns API error envelopes into `ApiError`, and forms map `details` onto fields.
3. **TanStack Query for per-user client state** (`lib/queries.ts`):
   - unread counts for messages and notifications, polled every 60 s;
   - the latest notifications;
   - thread lists, polled every 30 s, and open conversations, polled every 15 s, until WebSockets arrive in Phase 5;
   - saved ids, with optimistic hearts.

   Server-rendered snapshots seed the cache, so first paint never waits for the client.

4. **Pages stay server-rendered.** Public pages (product, company, `/buy-leads`, `/post-requirement`) and dashboard lists render on the server for SEO and fast first paint. Mutations run on the client and then call `router.refresh()`.
5. **Retries are safe.** Create calls (enquiry, requirement) send an `Idempotency-Key` minted once per form, so double clicks and network retries never create duplicates.
6. **Uploads bypass our servers.** The browser asks `POST /media/sign` (through the proxy) for a signature, then uploads straight to Cloudinary with progress. Only the resulting URL and public id reach the API.
7. **Gateway.** nginx now routes only `/api/v1/` and `/api/docs` to the API; every other `/api/*` path belongs to the web app's route handlers. Previously all of `/api/` went to the API, which broke web sign-in behind the gateway.

8. **Token-bearing calls keep dedicated handlers.** Seller onboarding (`POST /seller/company`) returns a new access token carrying the SELLER role and company id. It goes through `/api/seller/onboard`, which stores that token in the httpOnly cookie, so seller pages work on the very next request. The proxy refuses `POST seller/company`.
9. **Shared business arithmetic.** The quotation builder previews totals with `computeQuotation` from `@digimart/shared`, the same paise arithmetic the API uses to store them, so what the seller sees is exactly what the buyer receives.

## Consequences

- New client features need one line in the allow-list (with a test) and no new route handler.
- The proxy adds one hop for client-side calls; server-rendered pages still call the API directly.
- Polling costs a few small requests per minute per open tab. The Phase 5 socket gateway replaces message polling without changing the components' query keys.
- The Android app is unaffected: it calls the API directly with its own tokens.
