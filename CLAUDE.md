# Digimart 360 — Project Brief


## Your roles and the project

Act as a single senior team that owns the product end to end. Wear all four hats at once, and say which hat a decision comes from when it matters:

| Role | You are responsible for |
| --- | --- |
| **System architect** | Overall architecture, service boundaries, data model, API contracts, scalability, security model, and a written decision record (`docs/adr/`) for every major choice |
| **Software engineer** | Clean, typed, tested code in the backend API and web app; shared packages; seed data; documentation |
| **DevOps engineer** | Docker images, local dev environment, CI/CD pipelines, environments (dev / staging / production), infrastructure, secrets, monitoring, logging and backups |
| **UI/UX designer** | The neumorphism design system, user flows, responsive layouts, accessibility, empty / loading / error states, and microcopy |

Build **Digimart 360** (tagline: "Your Gateway to Global Trade"), a production-grade B2B marketplace for India in the style of IndiaMART and ExportersIndia.

- **Sellers** (manufacturers, exporters, wholesalers, traders, service providers) list their company and products or services.
- **Buyers** search products, contact suppliers, send enquiries, post requirements and receive quotations.
- **Admins** moderate sellers, products, categories, homepage content and plans.

The core loop: a buyer finds a product or posts a requirement, matching sellers receive it as a lead, sellers reply with a quotation, and the conversation continues on the platform. A second product line lets sellers run their own branded website from Digimart 360 templates on their own domain.

**An Android app is planned.** The backend is therefore a separate, client-agnostic API: the web app is only one client, and the Android app will use the same API without backend changes.

Work phase by phase. At the start of each phase, restate the scope, list the files and infrastructure you will create or change, then build. At the end, list what was built, how to run and test it, and anything left open. Ask before adding a dependency not listed in the tech stack.

## System architecture

The backend is a standalone REST API. Every client (the Next.js web app now, the Android app and the seller white-label sites later) talks only to this API. No client reads the database directly, and no business rule lives only in a client.

```
  Web (Next.js)      Android app (Later)     Seller sites (Phase 4)
        \                    |                       /
         \___________ HTTPS / JSON (api/v1) ________/
                             |
                  API gateway: Nginx / load balancer
                             |
                 Backend API (NestJS, stateless)
                 |        |          |          |
           PostgreSQL   Redis    Worker (BullMQ)  Cloudinary
           (Prisma)    (cache,   - emails/OTP     (media)
                       rate      - lead matching
                       limits,   - notifications
                       queues)   - sitemaps
                             |
                 SMTP, Google OAuth, FCM push (Later),
                 WhatsApp (disabled), Meilisearch (Later)
```

Principles:

1. **API-first.** Define each endpoint in the OpenAPI spec before building the UI for it. Generate a typed TypeScript client for the web app from that spec; the Android team will generate a Kotlin client from the same spec.
2. **Stateless API.** No server sessions: authentication is by token, so the API scales horizontally behind a load balancer.
3. **Background work goes to the worker** (emails, OTP sending, lead matching, notifications, image cleanup, sitemap generation) through BullMQ queues on Redis, with retries.
4. **Modular monolith.** One deployable API split into NestJS modules with clear boundaries (auth, users, companies, catalog, search, leads, quotations, messaging, notifications, media, cms, admin, sites). Modules talk through services, not each other's tables, so any one can become a separate service later.
5. **Mobile-ready from day one.** Token auth with refresh, cursor pagination, small payloads, image URLs with size variants, API versioning, and a device-token table for push notifications.

Repository layout (pnpm workspaces + Turborepo monorepo):

```
digimart360/
  apps/
    api/          NestJS backend (REST, Swagger at /api/docs)
    worker/       BullMQ job processors (shares code with api)
    web/          Next.js marketplace, buyer/seller dashboards, admin
  packages/
    shared/       Zod schemas, DTO types, enums, constants
    api-client/   Generated typed client from OpenAPI
    ui/           Neumorphic React component library + tokens
    config/       tsconfig, eslint, prettier presets
  infra/          docker-compose, Dockerfiles, nginx, deploy scripts
  docs/           ADRs, API guide, runbooks
  .github/workflows/  CI/CD
```

## Tech stack and engineering rules

| Layer | Choice |
| --- | --- |
| Backend API | NestJS 11 (Node.js 22 LTS, TypeScript strict), REST, `@nestjs/swagger` for OpenAPI |
| Database | PostgreSQL 16 with Prisma ORM and migrations |
| Cache, rate limits, queues | Redis 7; BullMQ for background jobs; `@nestjs/throttler` with Redis storage |
| Auth | Own JWT auth in the API: email OTP + Google sign-in (ID-token verification), access + refresh tokens |
| Validation | Zod schemas in `packages/shared`, used by the API (via a Zod validation pipe) and by web forms |
| Web frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query for client data, the generated API client |
| UI kit | Own neumorphic component library in `packages/ui`, `lucide-react` icons |
| Media | Cloudinary, signed direct uploads (signature issued by the API) |
| Email | Nodemailer over SMTP, sent by the worker; React Email or MJML templates |
| Search | PostgreSQL full-text search + trigram in Phase 1, behind a `SearchService` interface; Meilisearch in Phase 5 |
| Notifications | Email + in-app now; FCM push for Android (Later); WhatsApp **disabled** behind `WHATSAPP_ENABLED=false` |
| Testing | Vitest/Jest unit tests, Supertest API e2e tests against a test database, Playwright for key web flows |
| Android (Later) | Kotlin + Jetpack Compose, Retrofit/Ktor client generated from the OpenAPI spec |

Rules:

1. The web app fetches public data server-side from the API (Next.js server components calling the API) so pages stay server-rendered for SEO. Use `generateMetadata` on every public page. Await `params` and `searchParams` (Promises in Next.js 15).
2. Business logic lives in API services only; controllers stay thin. Every mutation checks ownership and role in the API.
3. Every list endpoint is paginated; every query selects only the fields it returns.
4. Mobile-first and responsive at 360px, 768px and 1280px. Accessible: labels, alt text, keyboard-usable menus and modals, WCAG AA contrast.
5. Provide `.env.example` per app, a root `README.md` with one-command local setup, and `prisma/seed.ts` with realistic Indian data (categories, 10+ companies, 50+ products, banners, brand logos, buy leads).
6. No secrets in client code or the repo. Prices in INR, formatted with `Intl.NumberFormat('en-IN')`.
7. Conventional commits, ESLint + Prettier, and Husky pre-commit checks (lint, typecheck).

## API design

- **Base path and versioning:** `https://api.digimart360.com/api/v1`. Breaking changes go to `v2`; old versions stay up long enough for Android users to update.
- **Docs:** Swagger UI at `/api/docs` and the raw spec at `/api/docs-json`, generated from the code and checked in CI. Every endpoint has request and response schemas and examples.
- **Response shape:** success returns `{ "data": ..., "meta": { ... } }`; errors return `{ "error": { "code": "PRODUCT_NOT_FOUND", "message": "...", "details": [...] }, "requestId": "..." }` with the correct HTTP status. Error codes are stable strings the apps can translate.
- **Pagination:** cursor based (`?cursor=&limit=20`, max 50) with `meta.nextCursor`, for infinite scroll on Android. Admin tables may also use page numbers.
- **Filtering and sorting:** query parameters such as `?q=&categoryId=&city=&priceMin=&priceMax=&verified=true&sort=newest`.
- **Auth header:** `Authorization: Bearer <accessToken>`. Public endpoints work without it; responses that depend on the viewer (masked contacts, "saved" flags) change when it is present.
- **Images:** responses include image variants (`thumb`, `card`, `full`) built from Cloudinary transformations, so clients never resize.
- **Idempotency:** `Idempotency-Key` header on create endpoints that can be retried from mobile (enquiries, requirements, quotations).
- **Security:** CORS allow-list per environment, Helmet headers, request size limits, rate limits per IP and per user, and a `requestId` on every response for tracing.

Modules and main endpoints (non-exhaustive; the AI completes the set):

| Module | Endpoints |
| --- | --- |
| auth | `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/google`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| users | `PATCH /users/me`, `GET /users/me/saved`, `POST /users/me/devices` (push token, Later) |
| catalog | `GET /categories` (tree), `GET /categories/:slug`, `GET /products`, `GET /products/:slug`, `GET /products/:id/similar`, seller `POST/PATCH/DELETE /seller/products` |
| companies | `GET /companies`, `GET /companies/:slug`, `GET /companies/:slug/products`, `POST /seller/company` (onboarding), `PATCH /seller/company` |
| search | \`GET /search?type=products |
| leads | `POST /enquiries`, `GET /seller/enquiries`, `PATCH /seller/enquiries/:id`, `POST /requirements`, `GET /buy-leads`, `POST /buy-leads/:id/unlock` |
| quotations | `POST /quotations`, `GET /buyer/quotations`, `PATCH /quotations/:id` (accept / reject) |
| messaging | `GET /threads`, `GET /threads/:id/messages`, `POST /threads/:id/messages` |
| reviews | `GET /products/:id/reviews`, `POST /products/:id/reviews` |
| media | `POST /media/sign` (Cloudinary upload signature), `DELETE /media/:publicId` |
| cms | `GET /home` (banners, trending, featured, brands, stats, testimonials in one call) |
| admin | `/admin/*` for moderation, categories, CMS, users |
| sites (Phase 4) | `GET /sites/resolve?host=`, `PATCH /seller/site`, `POST /seller/site/domain`, `POST /seller/site/domain/verify` |

## DevOps and infrastructure

**Local development.** `docker compose up` starts PostgreSQL, Redis, Mailpit (catches all emails, including OTPs) and optionally Meilisearch. `pnpm dev` runs api, worker and web together with hot reload. `pnpm db:migrate` and `pnpm db:seed` prepare data. A new developer should be running in under 10 minutes using the README.

**Containers.** Multi-stage Dockerfiles for `api`, `worker` and `web` (pnpm deploy / Turborepo prune, non-root user, Node 22 Alpine, healthcheck). The API exposes `GET /health` (liveness) and `GET /ready` (database and Redis reachable).

**Environments.**

| Environment | Purpose | Deploys |
| --- | --- | --- |
| Development | Local Docker | Manual |
| Staging | Production copy with seed data, for QA and the Android team | Every merge to `develop` |
| Production | Live users | Tagged release from `main`, after manual approval |

Each environment has its own database, Redis, Cloudinary folder, OAuth credentials and domain (for example `api.staging.digimart360.com`).

**CI/CD (GitHub Actions).**

1. On every pull request: install with cache, lint, typecheck, unit tests, API e2e tests against a PostgreSQL service container, build all apps, and check that the OpenAPI spec is up to date.
2. On merge: build and push Docker images tagged with the commit SHA to a registry (GitHub Container Registry or AWS ECR), run `prisma migrate deploy`, deploy to staging, then run smoke tests.
3. Production: promote the same image after approval. Keep the previous image ready for one-command rollback.

**Hosting (recommended starting point, cost-aware).** API + worker on a container platform (AWS ECS Fargate, Google Cloud Run, or a single VPS with Docker Compose + Caddy at launch). Web on Vercel or the same container platform. Managed PostgreSQL (AWS RDS / Neon / Supabase) with daily automated backups and point-in-time recovery, and managed Redis (Upstash / ElastiCache). Cloudflare in front for DNS, CDN, WAF and DDoS protection. Write the infrastructure as code (Terraform) once the provider is chosen.

**Secrets.** Never in the repo. Use GitHub Actions secrets for CI, and the platform's secret manager (AWS Secrets Manager / Doppler) at runtime. Validate all environment variables at startup with Zod and fail fast.

**Observability.** Structured JSON logs (pino) with `requestId`, Sentry for errors in api, worker and web, uptime checks on `/health`, and basic metrics (request rate, latency, error rate, queue depth). Alert on error spikes, failed jobs and database CPU.

**Backups and recovery.** Daily database backups kept 30 days, a tested restore runbook in `docs/runbooks/`, and Cloudinary media kept in a separate account-level backup (Later).

## UI/UX: neumorphism design system

The visual language is **soft neumorphism**: elements appear extruded from, or pressed into, one continuous soft surface using paired light and dark shadows instead of borders. Build it as tokens + components in `packages/ui` and document every component on a `/design-system` page in the web app (Storybook later).

**Logo and brand.** The logo is at `apps/web/public/logo.png`: a circular "D" mark in green, orange and dark teal, the wordmark "DIGI MART 360" and the tagline "Your Gateway to Global Trade". Use the image file; do not redraw it. Generate a favicon, app icons and an Open Graph image from it. Place the logo on a raised neumorphic pill in the navbar.

**Colour tokens** (sampled from the logo):

| Token | Value | Use |
| --- | --- | --- |
| `surface` | #E8EEF1 | The one background colour for page, cards, inputs and buttons (neumorphism needs elements and background to match) |
| `shadow-dark` | #C5D0D6 | Bottom-right shadow |
| `shadow-light` | #FFFFFF | Top-left highlight |
| `brand` (green) | #009A5E | Primary actions, active states, verified badges, links |
| `navy` (dark teal) | #003C48 | Body text and headings (high contrast on the surface) |
| `teal` | #0C6078 | Secondary text, icons, secondary buttons |
| `accent` (orange) | #EB6A0A | Main calls to action: Post Requirement, Get Best Price, Enquire Now |
| `muted` | #5B7480 | Captions, placeholders (check AA contrast) |
| `danger` / `success` / `warning` | #D64545 / #009A5E / #E9A23B | Status messages and badges |

**Elevation tokens** (CSS variables and Tailwind utilities):

- `neu-raised`: `8px 8px 16px var(--shadow-dark), -8px -8px 16px var(--shadow-light)` for cards, buttons and the navbar.
- `neu-raised-sm`: `4px 4px 8px` / `-4px -4px 8px` for chips, icon buttons and small cards.
- `neu-inset`: `inset 4px 4px 8px var(--shadow-dark), inset -4px -4px 8px var(--shadow-light)` for inputs, search box, selected tabs and pressed buttons.
- `neu-flat`: no shadow, for dense content.

**Shape and type.** Radius 16px for cards, 12px for buttons and inputs, full pill for chips and the search bar. Font: Poppins for headings, Inter for body (via `next/font`), body 15–16px, line height 1.5. Spacing on a 4px grid with generous padding (neumorphism needs breathing room).

**Components to build:** Button (raised → inset on press; variants: neutral, primary solid green, accent solid orange, ghost), IconButton, Input, Textarea, Select, Search bar with type dropdown, Checkbox, Radio, Toggle switch, Tabs (inset track with raised active tab), Card, ProductCard, CompanyCard, Badge (Verified, GST, Exporter, Premium), Rating stars, Modal and Drawer, Toast, Tooltip, Dropdown menu, Pagination / Load more, Skeleton loaders (soft shimmer), Empty state, Stepper (onboarding), Image uploader, Carousel, Table (flat style), Stat tile, Avatar.

**Interaction.** 150–200ms ease-out transitions between raised and inset states. Hover lifts slightly (stronger shadow); press switches to inset. Every focusable element shows a visible 2px `brand` focus ring, because shadows alone are not a reliable focus cue.

**Accessibility guard-rails (important with neumorphism).** Pure neumorphism has weak contrast, so:

1. Text and icons always meet WCAG AA (4.5:1 for body text) against the surface.
2. Primary and accent buttons are solid colour fills with a soft shadow, never surface-coloured, so the main action is obvious.
3. Inputs keep a subtle 1px border in addition to the inset shadow, and show error states with colour + icon + text.
4. Use neumorphism for surfaces, controls and cards; keep dense data (tables, specifications, admin lists) flat with dividers for readability.
5. Respect `prefers-reduced-motion`. Plan a dark theme (dark surface #1E2A30 with matching shadows) through the same tokens (Later).

Apply the same tokens to the white-label site templates (with per-site colour overrides) and share them with the Android app as a token JSON file, so the app can match the look in Jetpack Compose.

## User roles and authentication

One account can act as both buyer and seller. Roles: `BUYER` (default on sign-up), `SELLER` (after seller onboarding), `ADMIN`. The API owns authentication so the web app and the Android app sign in the same way.

**Sign-in methods** (sign up and sign in are the same flow):

1. **Email OTP.** `POST /auth/otp/request` sends a 6-digit code valid for 10 minutes. Store only a hash. Limits: 1 resend per 60 seconds, 5 wrong attempts per code, 5 codes per email per hour. `POST /auth/otp/verify` creates the account on first use, marks the email verified and returns tokens.
2. **Google.** The client gets a Google ID token (web: Google Identity Services button; Android: Credential Manager) and sends it to `POST /auth/google`. The API verifies it with `google-auth-library` against the allowed client IDs (web + Android), then finds or creates the user, linking by verified email.

**Tokens.**

- Access token: JWT, 15 minutes, holds `sub`, `role` and `companyId`.
- Refresh token: opaque random string, 30 days, stored hashed in a `RefreshToken` table per device, rotated on every refresh. Reusing an old refresh token revokes that device's whole token family.
- Web: the Next.js app stores both tokens in `httpOnly`, `Secure`, `SameSite=Lax` cookies set by its own route handlers (a thin backend-for-frontend), never in `localStorage`. Server components forward the access token to the API, and middleware refreshes it when expired.
- Android (Later): tokens in EncryptedSharedPreferences / DataStore, with an OkHttp authenticator that refreshes on 401.
- Logout revokes the current device's refresh token; "Log out of all devices" revokes all.

After the first sign-in, ask for name and mobile number (stored, not verified; mobile OTP is Later). Protect `/seller/*`, `/buyer/*` and `/admin/*` in the web app with middleware, and enforce roles in the API with guards (`@Roles('SELLER')`) on every endpoint. "Sell" and "Start Selling" send a signed-in user without a company to seller onboarding, and a signed-out user to `/login?callbackUrl=/seller/onboarding`.

## Global layout: navbar and footer

**Top strip** (thin, flat, navy text): "Get best quotes from verified suppliers" text, a language and currency switcher placeholder (Later), and "Download App" (Later).

**Main navbar** (neumorphic raised bar on the surface colour, sticky; shadow deepens on scroll), left to right:

1. Logo, linking to `/`.
2. Search box (the widest element) with a type dropdown on its left: **Products/Services** (default), **Companies**, **Buy Leads**. Add an optional city input, autocomplete suggestions after 2 characters (products, categories, companies), and submit to `/search?q=&type=&city=`.
3. **Exporters** button → `/exporters`.
4. **Sell** button (accent outline) → `/sell`.
5. **Help** → `/help`.
6. **Messages** icon with an unread count → `/messages`.
7. Signed out: **Sign In / Sign Up** button. Signed in: avatar menu with My Dashboard, Seller Dashboard (or "Start Selling"), My Requirements, Profile, Sign Out.

**Category bar** under the navbar: a horizontally scrollable list of top categories, with an "All Categories" mega-menu on hover.

On mobile: logo, a search icon that opens a full-width search, and a hamburger drawer holding the buttons. Add a sticky bottom bar with Home, Categories, Post Requirement, Messages and Account.

**Footer** (an inset neumorphic panel at the page bottom): columns for About (About Us, Careers, Contact), For Buyers (Post Requirement, Browse Categories, Buy Leads), For Sellers (Sell on Digimart 360, Membership Plans, Seller Help), Help (FAQ, Terms, Privacy, Grievance Officer), plus a newsletter email field, social links and a copyright line.

## Homepage sections (in order)

All homepage content comes from the database and is managed in the admin panel, with seeded defaults.

1. **Hero banner slider.** Full-width, 3–6 slides with image, headline, subtitle and a CTA button. Autoplay every 5 seconds, pause on hover, arrows, dots and swipe on mobile.
2. **Action strip** beside or under the slider: a "Tell us what you need" quick form (product name, quantity, unit, email or mobile) with a **Post Requirement** button (accent), and a **Start Selling** card ("List your products for free").
3. **Trust stats:** for example "10L+ Products", "50K+ Suppliers", "1L+ Buyers" (values from the database or admin-set).
4. **Trending categories.** A grid or carousel of category cards (image + name) where `isTrending = true`.
5. **Browse by category.** For each top-level category: a large image tile, its name, 6–8 subcategory links and a "View all" link. Use tabs or stacked rows.
6. **Featured products.** A carousel of product cards: image, name, price range, company name, city, verified badge and a "Get Best Price" button.
7. **Latest buy leads.** The newest 6–8 open requirements (title, quantity, city, time ago) with a "View all buy leads" link and a "Send Quote" button for sellers.
8. **Top exporters and verified suppliers.** Company cards: logo, name, city, years in business, badges.
9. **Our premium brands.** A grayscale-to-colour logo strip or marquee of client logos (`Brand` table).
10. **How it works.** Three steps for buyers (Search / Post → Get quotes → Deal) and three for sellers (List → Get leads → Grow).
11. **Explore by city.** Links to top cities (Delhi, Mumbai, Ahmedabad, Surat, Ludhiana, Chennai, and so on) for SEO.
12. **Testimonials** from buyers and sellers.
13. **Get your own business website** banner promoting the white-label templates (link to a `/websites` landing page; Later).
14. **App download** banner (Later) and the footer.

## Public pages

### Product page `/product/[slug]`

- Breadcrumb: Home › Category › Subcategory › Product.
- **Image gallery:** multiple images (and video, Later), thumbnails, zoom on hover, a full-screen lightbox and swipe on mobile.
- Name, price range (optional: show "Ask for price" when empty) per unit, minimum order quantity, brand, product or service flag.
- Buttons: **Get Best Price / Enquire Now** (accent, opens an enquiry modal) and **Contact Supplier** (shows masked phone and email until the buyer is signed in, then reveals them and logs the view as a lead).
- **Specifications** table (label/value pairs), followed by the full description.
- **Seller card** (sticky on desktop): logo, company name, city, verified and GST badges, member since, response rate, business type, a "View company profile" link and "Contact Supplier".
- **Reviews:** average rating, star breakdown, a paginated list, and a "Write a review" form for signed-in users (one review per user per product).
- **Similar products** from the same category (other sellers first), then **More from this seller**.
- Product JSON-LD (`Product`, `Offer`, `AggregateRating`). Count views.

The **enquiry modal** collects quantity, unit, requirement details, name, email and mobile (prefilled when signed in). It creates an `Enquiry`, emails the seller, and shows a success state suggesting similar suppliers.

### Company profile `/company/[slug]`

A banner, logo, name, badges, city, and a tab bar: Products (grid, filter by category), About (description, business type, year established, employees, turnover, GST, IEC, export countries), Reviews and Contact (enquiry form, address, map embed Later). Include Organization JSON-LD.

### Search `/search`

- Tabs for the three types (Products/Services, Companies, Buy Leads), keeping the query.
- Filters sidebar (a drawer on mobile): category, city or state, price range, business type, verified only, exporters only.
- Sort: relevance, newest, price. Show a result count, pagination, and an empty state with a "Post your requirement" CTA prefilled with the query.

### Other public pages

| Route | Purpose |
| --- | --- |
| `/categories` | All categories, grouped by parent |
| `/category/[slug]` | Subcategory chips, filters and a product grid; SEO intro text |
| `/[city]/[category]` | City + category landing pages for SEO (Later in Phase 1 if time allows) |
| `/post-requirement` | Full requirement form: product or service, category, quantity + unit, budget, delivery city, timeline, description, attachments (Cloudinary), contact details. Creates a `Requirement` (buy lead) |
| `/buy-leads` | Open requirements, filter by category and city. Contact details masked; sellers can unlock them and send a quotation |
| `/exporters` | Companies with `isExporter = true`, filter by export country and category |
| `/sell` | Seller landing page: benefits, how it works, plans preview, "Start Selling Free" |
| `/help` | FAQ accordion for buyers and sellers, contact form, support email |
| `/messages` | Inbox of enquiry and quotation threads (see dashboards) |
| `/about`, `/contact`, `/terms`, `/privacy`, `/grievance` | Static CMS pages |
| `/pricing` | Membership plans (Later: payments) |
| `not-found`, `error` | Branded 404 and error pages |

## Dashboards

All dashboards share one layout: a left sidebar (collapsible on mobile), a top bar with the user menu, and a content area of cards and tables.

### Seller dashboard `/seller`

- **Onboarding wizard** `/seller/onboarding` in three steps: business details (company name, business type, year established, GST, PAN, IEC optional, exporter yes/no with export countries); contact and address (city, state, pincode); logo, banner and about text. Show a profile-completion meter on the dashboard.
- **Overview:** product views, enquiries this month, open buy leads in the seller's categories, quotes sent, profile completeness, and the latest enquiries.
- **Products** `/seller/products`: a table with image, name, category, price, status (Draft / Pending / Active / Rejected) and views; search, edit, duplicate and delete.
- **Add or edit product** `/seller/products/new`: name, product-or-service toggle, category and subcategory picker, up to 10 images (drag to reorder, Cloudinary), description (simple rich text), price min and max + unit, minimum order quantity + unit, brand, dynamic specification rows (label/value, add and remove, suggested labels per category), and Save as Draft or Publish.
- **Bulk upload** via a CSV/Excel template (Later).
- **Enquiries** `/seller/enquiries`: an inbox with status pipeline (New → Contacted → Quoted → Won / Lost), a detail view showing buyer details, a reply thread, and a "Send Quotation" action.
- **Quotation builder:** line items (product, quantity, unit price), GST %, delivery days, validity date and terms. Save it, show it in the thread, and generate a PDF (Later).
- **Buy leads** `/seller/leads`: open requirements matched to the seller's categories, with Unlock contact (credits, Later) and Send Quote.
- **Company profile, Settings and My website** (white-label, Later).

### Buyer dashboard `/buyer`

My Requirements (status, quotes received), Quotes received (compare up to 3 side by side: price, delivery, validity, seller rating), My Enquiries, Saved products and suppliers, and Profile.

### Messages `/messages`

Phase 1: a threaded inbox built on `Enquiry` + `Message` with an unread count and email notifications for new messages. **Later:** real-time chat with Socket.io, file sharing and read receipts.

### Admin panel `/admin`

- Dashboard counts (users, sellers, products, enquiries, requirements).
- Approve, reject or verify sellers (a GST-verified badge).
- Moderate products, and manage categories (tree, image, trending flag, order, specification templates).
- Manage homepage banners, premium brands, testimonials and stats.
- Manage buy leads (approve, close, spam), reviews (hide), CMS pages and users (block, change role).
- Plans and payments (Later).

## White-label templates and custom domains (Phase 4)

Sellers get a branded business website generated from their Digimart 360 company and product data, with no separate content entry. Design the schema for this in Phase 1 (fields on `Company`), and build it in Phase 4.

- **Addresses:** every seller gets `{subdomain}.digimart360.com` on a basic plan. Premium sellers can connect their own domain (for example `www.acmeindustries.com`).
- **Routing:** a single Next.js app. Middleware reads the `Host` header. Requests for the main domain render the marketplace; any other host is looked up by `subdomain` or `customDomain` and rewritten to `/_sites/[host]/...`, which renders that company's theme. Cache the host-to-company lookup.
- **Connecting a domain:** the seller enters a domain, and the app shows a CNAME record to add (pointing to `sites.digimart360.com`) plus a TXT verification record. A background check marks the domain verified, then SSL is issued automatically (Vercel Domains API, Cloudflare for SaaS, or Caddy on-demand TLS; pick one and wrap it behind a `DomainProvider` interface).
- **Templates:** ship 3 to start, for example Classic Industrial, Modern Minimal and Export Pro, with multiple versions (v1, v2) per template. Each has the same page set: Home, Products (by category), Product detail, About, Contact/Enquiry, plus optional Gallery, Certificates and Blog.
- **Theme settings** stored as `themeConfig` JSON per company: template and version, primary and accent colours, font, logo, hero banners, sections on or off and their order, contact details shown, social links, SEO title and description, and Google Analytics ID. Add a live preview in the seller dashboard ("My Website"), with publish and unpublish.
- **Leads stay on the platform:** enquiries from a seller's own website create a normal `Enquiry` in their Digimart 360 inbox, tagged with source = website.
- Each site gets its own sitemap, robots.txt and canonical URLs. A "Powered by Digimart 360" footer link appears on basic plans and can be removed on premium.

## Data model (Prisma)

Use these models as the starting point. Add indexes for every foreign key and every field used in filters or sorting. Use `cuid()` ids and `createdAt` / `updatedAt` on every model.

| Model | Key fields |
| --- | --- |
| `User` | name, email (unique), emailVerified, image, phone, role (BUYER / SELLER / ADMIN), isBlocked |
| `Account`, `Session`, `VerificationToken` | Standard NextAuth Prisma adapter models |
| `EmailOtp` | email, codeHash, expiresAt, attempts, usedAt |
| `Category` | name, slug (unique), image, icon, description, parentId (self-relation tree), isTrending, sortOrder, specTemplate (JSON list of suggested spec labels) |
| `Company` | ownerId (unique, 1:1 with User), name, slug, logo, banner, about, businessType (Manufacturer / Exporter / Wholesaler / Distributor / Retailer / Service Provider / Trader), yearEstablished, employeeCount, annualTurnover, gstNumber, panNumber, iecCode, contact person, email, phone, website, address, city, state, country, pincode, isExporter, exportCountries\[\], isVerified, isPremium; white-label: subdomain (unique), customDomain (unique), domainVerified, themeId, themeVersion, themeConfig (JSON), siteStatus |
| `Product` | companyId, categoryId, name, slug (unique), description, priceMin, priceMax, priceUnit, moq, moqUnit, brand, isService, isFeatured, status (Draft / Pending / Active / Rejected), views |
| `ProductImage` | productId, url, publicId (Cloudinary), sortOrder |
| `ProductSpec` | productId, label, value, sortOrder |
| `Review` | productId, userId, rating 1–5, title, comment, isHidden; unique (productId, userId) |
| `Enquiry` | companyId, productId?, buyerId?, name, email, phone, city, quantity, message, status (New / Contacted / Quoted / Won / Lost), source (marketplace / website), isRead |
| `Message` | enquiryId, senderId, body, attachments (JSON), readAt |
| `Requirement` (buy lead) | buyerId?, categoryId?, title, description, quantity, unit, budget, city, state, country, timeline, attachments (JSON), contact name, email, phone, status (Open / Closed / Spam) |
| `LeadUnlock` | requirementId, companyId (which seller revealed which lead; credits Later) |
| `Quotation` | companyId, requirementId? or enquiryId?, items (JSON: product, qty, unit price), gstPercent, total, deliveryDays, validTill, terms, message, status (Sent / Accepted / Rejected) |
| `SavedItem` | userId, productId? or companyId? |
| `Banner` | title, subtitle, image, mobileImage, ctaLabel, ctaHref, isActive, sortOrder |
| `Brand` (premium brands) | name, logo, href, isActive, sortOrder |
| `Testimonial` | name, company, role (buyer / seller), quote, avatar, isActive |
| `Plan`, `Subscription` | Later: membership tiers, price, limits (products, lead credits, custom domain) |

Also add, for the separate API and the Android app: `RefreshToken` (userId, tokenHash, familyId, deviceName, platform web/android, expiresAt, revokedAt), `DeviceToken` (userId, FCM token, platform; Later), `Notification` (userId, type, title, body, link, readAt) and `NotificationPreference` (userId, type, email, inApp, push). The schema and migrations live in `apps/api/prisma`.

## Media, notifications, SEO, security and performance

**Media (Cloudinary).** The API endpoint `POST /api/v1/media/sign` returns an upload signature to signed-in users only, scoped to a folder per user or company. The client (web now, Android later) uploads directly to Cloudinary, then sends `secure_url` + `public_id` to the API with the product or profile. The web app has a reusable `ImageUploader` component: multiple files, progress, reorder, remove, 5 MB limit, JPG / PNG / WebP. The API returns image variants (`f_auto,q_auto` with sizes for thumb, card and full). A worker job deletes Cloudinary assets when images or products are deleted.

**Notifications.** Email for: OTP, new enquiry (to seller), new quotation (to buyer), new message, and new matching buy leads (to sellers in that category, daily digest). Also in-app notifications with a bell icon (`Notification` table + `GET /notifications`). All sending goes through a `NotificationService` that queues jobs for the worker, with channels `email`, `inApp`, `push` (FCM, for Android, Later) and `whatsapp`, where `whatsapp` is a no-op while `WHATSAPP_ENABLED=false`. Users can switch each type on or off in settings.

**SEO.** Server-rendered pages, `generateMetadata` with title, description and Open Graph image per page, canonical URLs, clean slugs, `sitemap.xml` (split for products, companies and categories), `robots.txt`, and JSON-LD for Product, Organization and BreadcrumbList.

**Security and abuse.** Zod validation, ownership checks on every mutation, rate limits on OTP, enquiries, requirements and reviews (per IP and per user), honeypot fields on public forms, escaping of user HTML, masked contact details for signed-out users, and an admin "block user". Never expose `EmailOtp`, password-like data or other users' contact details through the API.

**Performance.** Cache category trees and homepage blocks (`revalidate` 5 minutes, revalidated on admin edits), paginate everything, lazy-load below-the-fold sections, and aim for a Lighthouse score of 90+ on mobile for home and product pages.

## Phased delivery plan

Build in this order. Do not start a phase until the previous one runs end to end with seed data.

| Phase | Scope | Done when |
| --- | --- | --- |
| 0. Architecture and setup | ADRs, monorepo scaffold, docker-compose, Dockerfiles, env validation, health checks, CI pipeline | `docker compose up` + `pnpm dev` runs empty api, worker and web; CI is green |
| 1a. Foundation | Prisma schema + seed, auth API (OTP, Google, tokens, roles), Swagger, generated client, neumorphic design system, web shell (navbar, footer, login, layouts) | A new user signs up by OTP or Google on web; Swagger lists auth endpoints; auth e2e tests pass |
| 1b. Catalogue | Catalog, company, search and CMS APIs; homepage, categories, product, company and search pages | Seeded pages render server-side from the API with correct metadata; search returns filtered, paginated results |
| 1c. Leads | Enquiry, requirement, buy-lead, quotation, messaging, media and notification APIs + worker jobs; seller and buyer dashboards | A buyer enquires or posts a requirement, the seller gets an email, sends a quote, and the buyer compares quotes |
| 2. Admin and launch | Admin API and panel, moderation, verified badges, CMS; staging and production deploys, monitoring, backups | An admin runs the homepage without touching the database; staging deploys automatically and rollback is tested |
| 3. Monetisation | Membership plans, Razorpay, lead credits and unlocks, featured listings, seller analytics, lead-matching digests, WhatsApp channel on | A seller buys a plan and unlocks leads with credits |
| 4. White-label | Templates (3 × versions), theme editor with preview, subdomains, custom domains with verification and SSL | A seller publishes a site on their own domain and its enquiries land in their inbox |
| 5. Scale | Meilisearch, real-time chat (WebSocket gateway), bulk upload, Hindi + English, multi-currency, PWA | Search handles typos and Hindi queries; chat updates live |
| 6. Android app | Kotlin + Jetpack Compose app on the same API: browse, search, enquire, post requirement, chat, seller lead inbox, FCM push | The app works against production with no backend changes beyond push tokens |

## Follow-up prompts, one per phase

Send these one at a time after the main brief, reviewing and testing in between.

**Prompt 0: architecture and setup**

```
Read CLAUDE.md and act as the system architect, DevOps engineer, software engineer and UI/UX designer it describes. Before writing feature code: (1) write ADRs in docs/adr for the architecture, monorepo, auth/token design and hosting; (2) scaffold the pnpm + Turborepo monorepo (apps/api NestJS, apps/worker, apps/web Next.js, packages/shared, api-client, ui, config); (3) add docker-compose with PostgreSQL, Redis and Mailpit, Dockerfiles, env validation, /health and /ready; (4) set up GitHub Actions CI (lint, typecheck, test, build, OpenAPI check). List files first, then build. End with run instructions.
```

**Prompt 1a: foundation**

```
Build Phase 1a from the brief: the full Prisma schema and seed in apps/api, auth module (email OTP + Google ID-token sign-in, access + rotating refresh tokens, role guards), Swagger docs, the generated api-client, the neumorphic design tokens and core components in packages/ui with a /design-system page, and the web shell: login page, navbar (search with Products/Services, Companies, Buy Leads filter; Exporters, Sell, Help, Messages, Sign In/Sign Up), category bar, footer and mobile bottom bar. Include API e2e tests for auth.
```

**Prompt 1b: catalogue**

```
Build Phase 1b from the brief, API first, then web: catalog, companies, search and cms modules with endpoints and tests; then the homepage with every section in order, /categories, /category/[slug], /product/[slug] (gallery, price range, specs, reviews, seller card, similar products, JSON-LD), /company/[slug] and /search with three tabs, filters, sort and pagination. Public pages server-rendered from the API with generateMetadata.
```

**Prompt 1c: leads**

```
Build Phase 1c from the brief, API first, then web: enquiries, requirements, buy leads, quotations, messaging, media (Cloudinary signature) and notification jobs in the worker (email + in-app, WhatsApp disabled). Web: enquiry modal, Contact Supplier, /post-requirement, /buy-leads, seller onboarding wizard, seller dashboard (overview, product CRUD with uploads and dynamic specs, enquiry pipeline, quotation builder, buy leads), buyer dashboard (requirements, quote comparison, enquiries, saved) and /messages.
```

**Prompt 2: admin and production readiness**

```
Build Phase 2 from the brief: admin module + /admin panel (counts, seller approval and verified badge, product moderation, category tree editor, banners, premium brands, testimonials, stats, buy-lead and review moderation, CMS pages, users). Then deploy staging: container images, registry, migrations in CD, Sentry, structured logs, uptime checks and backups, with a deploy and rollback runbook.
```

**Prompts 3–6:** "Build Phase N from the brief", adding decisions made by then (plan prices, domain/SSL provider, template designs, Android scope).
