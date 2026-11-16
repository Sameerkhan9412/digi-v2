# Digimart 360

**Your Gateway to Global Trade.** A B2B marketplace for India: sellers list companies and products, buyers search, enquire and post requirements, and sellers reply with quotations.

The backend is a client-agnostic REST API shared by the web app now and the Android app later. See [`CLAUDE.md`](CLAUDE.md) for the product brief and [`docs/adr`](docs/adr) for architecture decisions.

## Quick start (about 10 minutes)

Prerequisites: **Node 22 LTS** (`nvm use`), **pnpm 10** (`npm i -g pnpm@10`), **Docker** with Compose v2.20+.

```bash
pnpm bootstrap   # copy .env files, install, start Postgres/Redis/Mailpit, run migrations
pnpm db:seed     # realistic Indian demo data (15 companies, 63 products, buy leads, CMS)
pnpm dev         # api :4000, worker :4001, web :3000, all with hot reload
```

`pnpm bootstrap` is equivalent to:

```bash
node scripts/setup-env.mjs     # apps/*/.env from .env.example (existing files are kept)
pnpm install
docker compose up -d --wait    # PostgreSQL 16, Redis 7, Mailpit
pnpm db:migrate
```

| URL                                                          | What                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------- |
| http://localhost:3000                                        | Marketplace homepage (every section, from GET /api/v1/home) |
| http://localhost:3000/login                                  | Sign in with an email code (or Google when configured)      |
| http://localhost:3000/design-system                          | Neumorphic tokens and every UI component                    |
| http://localhost:3000/search?q=cardamom                      | Search (products, suppliers, buy leads) with filters        |
| http://localhost:3000/product/green-cardamom-8-mm-bold-kochi | A seeded product page                                       |
| http://localhost:4000/api/docs                               | Swagger UI (raw spec: `/api/docs-json`)                     |
| http://localhost:4000/health · `/ready`                      | API liveness / readiness (PostgreSQL + Redis)               |
| http://localhost:4001/health · `/ready`                      | Worker liveness / readiness                                 |
| http://localhost:8025                                        | Mailpit: every email the platform sends (OTP codes, alerts) |

## Repository layout

```
apps/api            NestJS 11 REST API (/api/v1), Prisma, Swagger
apps/worker         BullMQ job processors (emails, leads, notifications)
apps/web            Next.js 15 marketplace, dashboards, admin
packages/shared     Zod env helpers, response/error types, constants, formatINR
packages/api-client openapi.json + generated typed client (also the Android contract)
packages/ui         Neumorphic design tokens (theme.css, tokens.json) and components
packages/config     tsconfig / ESLint / Prettier presets
infra/              docker-compose, Dockerfiles, nginx gateway
docs/adr            Architecture Decision Records
```

## Everyday commands

| Command                                      | Does                                                                                                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                   | Run api, worker and web with hot reload                                                                                                              |
| `pnpm build`                                 | Build everything (Turborepo, cached)                                                                                                                 |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Quality gates (also run by the pre-commit hook and CI)                                                                                               |
| `pnpm test:e2e`                              | API e2e tests. Needs `docker compose up` (uses the `digimart_test` database) and `pnpm --filter @digimart/api exec prisma migrate deploy` against it |
| `pnpm format`                                | Prettier                                                                                                                                             |
| `pnpm db:migrate` / `db:seed` / `db:studio`  | Prisma migrate dev / seed / studio                                                                                                                   |
| `pnpm admin:create --email <inbox>`          | Create the first admin (or promote an account) in any environment; inside the API image: `node dist/cli/create-admin.js --email …`                   |
| `pnpm openapi:generate`                      | Regenerate `packages/api-client` from the API. **Commit the result**; CI fails on drift                                                              |
| `docker compose --profile apps up --build`   | Run the production images behind nginx at http://localhost:8080                                                                                      |
| `docker compose --profile search up -d`      | Also start Meilisearch (Phase 5)                                                                                                                     |

## Signing in locally

1. Open http://localhost:3000/login and enter any email address.
2. The 6-digit code arrives in **Mailpit** (http://localhost:8025): the worker sends it over SMTP.
3. New accounts are `BUYER`s and are asked for a name and mobile number once.

Seeded accounts (sign in the same way):

| Email                                                                    | Role   |
| ------------------------------------------------------------------------ | ------ |
| `admin@digimart360.example`                                              | ADMIN  |
| `owner@jodhpur-wood-arts.example` (awaiting approval in the admin panel) | SELLER |
| `owner@<company-slug>.example`, e.g. `owner@surat-silk-mills.example`    | SELLER |
| `priya.sharma@buyer.example` (and 5 more `@buyer.example` buyers)        | BUYER  |

**Google sign-in:** create an OAuth client (type _Web application_) in Google Cloud Console with `http://localhost:3000` as an authorised JavaScript origin. Then set its id as `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in `apps/web/.env` and add it to `GOOGLE_CLIENT_IDS` in `apps/api/.env` (comma-separate the Android client id later). Leave both empty to hide the button.

Auth design: [ADR-0004](docs/adr/0004-authentication-and-tokens.md). Tokens live in httpOnly cookies set by the web app's `/api/auth/*` route handlers; the Android app calls the same API endpoints directly.

## Leads, quotations and notifications (Phase 1c API)

The seed includes six buyer enquiries in different pipeline stages (with replies and quotations), two buy leads with competing quotations, a contact reveal, a guest enquiry, a pending guest requirement and in-app notifications. Sign in as `priya.sharma@buyer.example` (buyer) and `owner@kerala-spice-traders.example` (seller) to see both sides.

- Notifications go **API → `notifications` queue → worker**. The worker writes the in-app row and sends the email, which you can see in Mailpit. Push and WhatsApp are off (`WHATSAPP_ENABLED=false`).
- The daily buy-lead digest runs at `DIGEST_CRON` (09:00 IST by default).
- The worker now needs `DATABASE_URL`. If your `apps/worker/.env` predates Phase 1c, add the line from `.env.example` (or delete the file and run `node scripts/setup-env.mjs`).
- Uploads need Cloudinary credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) in both `apps/api/.env` and `apps/worker/.env`. Without them, `POST /media/sign` returns `MEDIA_UNAVAILABLE`.
- Create endpoints (`/enquiries`, `/requirements`, `/quotations`) accept an `Idempotency-Key` header for safe retries.

Seller workspace: `POST /seller/company` turns any signed-in user into a seller and returns a new access token. The company starts PENDING (hidden from the marketplace until an admin approves it in Phase 2; seeded companies are approved). Sellers manage products with `/seller/products` (drafts, publish, duplicate, images and specs) and see their dashboard at `GET /seller/overview`. Buyers save products and suppliers with `/users/me/saved`.

Buyer web (Phase 1c): **Get Best Price** opens the enquiry modal on product and company pages, and **Contact Supplier** reveals phone and email once signed in. Also new: `/post-requirement` (with attachments), the homepage quick form, `/buy-leads`, the buyer dashboard (`/buyer`: requirements, quotes with side-by-side comparison, enquiries, saved), `/messages`, the notification bell and `/account/notifications`. Client components call the API through the same-origin proxy `/api/bff/...` (ADR-0011).

Seller web (Phase 1c): "Sell" / "Start Selling" leads to the three-step onboarding wizard (`/seller/onboarding`). The seller dashboard (`/seller`) has an overview with the profile-completion meter, products (list, add and edit with Cloudinary multi-image upload and reorder, specification rows, draft or publish, duplicate, delete), the enquiry inbox with its New → Contacted → Quoted → Won / Lost pipeline, the quotation builder (from an enquiry or a buy lead), sent quotations, matched buy leads with Send Quote, and the company profile. Try it as `owner@kerala-spice-traders.example`, or sign up a new account and start selling.

Design: [ADR-0009](docs/adr/0009-leads-messaging-notifications.md), [ADR-0010](docs/adr/0010-seller-workspace.md) and [ADR-0011](docs/adr/0011-web-client-data.md).

## Admin panel (Phase 2)

Sign in as `admin@digimart360.example` and open http://localhost:3000/admin.

| Area                | What admins do                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Dashboard           | Platform counts, the three moderation queues and recent admin activity                                           |
| Sellers             | Approve, reject (with a reason) or suspend; Verified, GST-verified and Premium badges; full business details     |
| Products            | Review queue; approve or reject with a reason; feature live products on the homepage                             |
| Buy leads           | Approve guest requirements; close, mark as spam or reopen                                                        |
| Reviews             | Hide or restore; ratings update at once                                                                          |
| Categories          | Two-level tree editor: add, edit, reorder, hide; images, icon, trending flag, SEO text, suggested spec labels    |
| Homepage            | Hero banners, trust stats, premium brands and testimonials (add, edit, reorder, show/hide)                       |
| Pages and Help FAQs | Edit about, contact, terms, privacy and grievance with a live preview; FAQs for `/help`                          |
| Users               | Search, change role, block (signs the user out everywhere at once, optionally suspends their company) or unblock |
| Activity log        | Every admin change: who, what, when and why                                                                      |

The seed puts one seller (`Jodhpur Wood Arts`), one product and one guest buy lead in the queues. In other environments create the first admin with `pnpm admin:create --email you@company.com` and sign in with an email code. Admin uploads need the same Cloudinary credentials as sellers. Design: [ADR-0012](docs/adr/0012-admin-back-office.md).

## Plans, credits and payments (Phase 3)

Sellers buy annual plans (Free, Silver, Gold, Platinum) and lead-credit packs on `/pricing` through Razorpay Checkout. They pay GST and get a GST invoice by email and under **Seller dashboard → Plan & billing**. One credit unlocks one buy lead's contact details (the cost is shown before confirming; a lead is never charged twice). Plan credits arrive monthly. Gold and Platinum sellers appear in homepage Featured Products and rank higher in search; Platinum sellers fill the Premium Brands strip; cards show Silver, Gold and Platinum badges ([ADR-0015](docs/adr/0015-plan-visibility-monthly-credits.md)). Sellers see daily product views, profile views, contact reveals and enquiries for the last 30 or 90 days at `/seller/analytics`; a new buy lead is matched to sellers in its category (ranked by plan, city and response rate) and emailed instantly to paid plans or in the daily digest to free ones ([ADR-0016](docs/adr/0016-seller-analytics-lead-matching.md)). Limits (products, featured products, credits) are enforced by the API; plans do not auto-renew, and reminders go out 15, 7 and 1 days before the end. Admins manage plans, payments, refunds and credits under **Admin → Payments** and **Plans & packs**. Design: [ADR-0014](docs/adr/0014-payments-plans-credits.md).

To try payments locally:

1. Create a free Razorpay account and copy the **test** keys (Settings → API Keys) into `apps/api/.env` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Set any value for `RAZORPAY_WEBHOOK_SECRET`.
2. Fill in `INVOICE_LEGAL_NAME`, `INVOICE_GSTIN` and `INVOICE_ADDRESS`. Any valid-looking GSTIN works for testing, e.g. `29AABCD1234E1Z5`.
3. Sign in as `owner@kerala-spice-traders.example` (Gold plan ending in 10 days) and open http://localhost:3000/pricing. Pay with Razorpay's test card or UPI `success@razorpay`.
4. Without a public webhook URL, the checkout confirms the payment by asking Razorpay directly after about 10 seconds.

## Seller websites (Phase 4)

Every paid seller can publish a branded website built from their Digimart 360 company and product data, with nothing entered twice. It is served on `<subdomain>.<SITES_ROOT_DOMAIN>` or on their own verified domain. The Next.js middleware reads the `Host` header and rewrites seller hosts to `/_sites/<host>/…`, which renders the seller's template: Classic Industrial, Modern Minimal or Export Pro (v1 each). Enquiries from a site land in the seller's inbox tagged _Website_. Unpublished sites, expired plans and unknown hosts show a friendly placeholder. Design: [ADR-0017](docs/adr/0017-seller-site-engine.md).

Sellers manage their site at **Seller dashboard → My website** (`/seller/website`): choose a template and colours, edit banners, section order, certificates and gallery, claim an address, preview, then publish or unpublish. Publishing needs an approved company and a Silver plan or above. Design: [ADR-0018](docs/adr/0018-seller-site-editor.md).

Gold plans and above can connect their own domain on the same page. The editor shows the DNS records to add (a TXT record to prove ownership and a CNAME to `sites.<root domain>`), a worker checks every 5 minutes, and Caddy issues the HTTPS certificate on the first visit once the API approves the name. Design: [ADR-0019](docs/adr/0019-custom-domains-and-tls.md).

After `pnpm db:seed`, open these locally (browsers resolve `*.localhost` to your machine):

| Address                              | What you see                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| http://keralaspice.localhost:3000    | Export Pro, Gold plan                                                                                                                                         |
| http://suratsilk.localhost:3000      | Modern Minimal, Silver plan                                                                                                                                   |
| http://moradabadbrass.localhost:3000 | Redirects to its custom domain `www.moradabadbrass.example` (Platinum). Add `127.0.0.1 www.moradabadbrass.example` to your hosts file to view it on port 3000 |
| http://shreeganesh.localhost:3000    | Placeholder: site not published                                                                                                                               |
| http://bharattmt.localhost:3000      | Placeholder: free plan                                                                                                                                        |

## API conventions

- Base path `/api/v1`; probes at `/health` and `/ready`.
- Success `{ "data": ..., "meta": {} }`; error `{ "error": { "code", "message", "details" }, "requestId" }`. Codes are stable strings (`packages/shared/src/api/error-codes.ts`).
- Send `x-request-id` to correlate logs; the API echoes it (or mints one).
- Every app validates its environment with Zod at startup and refuses to boot on bad config. Each app documents its variables in `.env.example`.
- Every route needs `Authorization: Bearer <accessToken>` unless marked public. Request and response shapes are Zod schemas in `packages/shared` ([ADR-0007](docs/adr/0007-zod-schemas-as-api-contract.md)); validation errors return `VALIDATION_FAILED` with one `details` entry per field.

## Deploying

Staging (one Ubuntu VPS, Docker Compose and Caddy for HTTPS) deploys automatically on every merge to `develop`: tests, images pushed to GitHub Container Registry, a safety backup, `prisma migrate deploy`, health-checked restart and smoke tests. First-time server setup, GitHub secrets, rollback and restore are in [`docs/runbooks/deploy.md`](docs/runbooks/deploy.md). Design: [ADR-0013](docs/adr/0013-staging-on-a-vps.md). After a release that adds features, walk through [`docs/runbooks/staging-verification.md`](docs/runbooks/staging-verification.md).

Errors go to Sentry when `SENTRY_DSN` is set (off by default locally). Logs are structured JSON (pino) with a `requestId` that also appears in API error responses and Sentry events.

## Commits and CI

Conventional Commits (`feat(api): ...`, `fix(web): ...`), enforced by commitlint. The pre-commit hook runs Prettier on staged files, then lint and typecheck.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every PR, on pushes to `main`, and inside every staging deploy: format, lint, typecheck, unit tests, build, OpenAPI drift check, migrations + API e2e against Postgres/Redis service containers, and Docker builds of every image (api, worker, web, backup).

## Troubleshooting

- **Port already in use**: stop local Postgres/Redis, or change the host ports in `infra/docker-compose.yml`.
- **`[api] Invalid environment configuration`**: the message lists each bad variable; compare with `apps/api/.env.example`.
- **`digimart_test` database missing**: it is created on the first `docker compose up`. If your volume predates it, run `docker compose exec postgres createdb -U digimart digimart_test`.
- **Windows**: use Git Bash or PowerShell; all scripts are cross-platform.
- **`EPERM: operation not permitted, rename ... query_engine-windows.dll.node`**: something has the Prisma engine file open while the client is being regenerated. `pnpm db:generate` already skips when the client matches the schema (and never runs the API's and the worker's generate at the same time), so this only appears after you change `schema.prisma` while the API is running. Stop the API (and the worker), run `pnpm db:generate`, start them again. `PRISMA_GENERATE_FORCE=1 pnpm db:generate` regenerates even when the client looks current.
