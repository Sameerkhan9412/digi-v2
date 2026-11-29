# Architecture Decision Records

Each major decision gets a short, numbered record. Records are immutable once accepted: to change a decision, add a new ADR that supersedes the old one and update the old one's status.

| #                                               | Title                                                                        | Status   |
| ----------------------------------------------- | ---------------------------------------------------------------------------- | -------- |
| [0001](0001-record-architecture-decisions.md)   | Record architecture decisions                                                | Accepted |
| [0002](0002-system-architecture.md)             | System architecture: API-first modular monolith                              | Accepted |
| [0003](0003-monorepo-and-tooling.md)            | Monorepo layout and tooling                                                  | Accepted |
| [0004](0004-authentication-and-tokens.md)       | Authentication and token design                                              | Accepted |
| [0005](0005-hosting-and-environments.md)        | Hosting, environments and delivery                                           | Accepted |
| [0006](0006-design-tokens-and-contrast.md)      | Design tokens and WCAG contrast adjustments                                  | Accepted |
| [0007](0007-zod-schemas-as-api-contract.md)     | Zod schemas are the single source of the API contract                        | Accepted |
| [0008](0008-search-and-pagination.md)           | Search and pagination                                                        | Accepted |
| [0009](0009-leads-messaging-notifications.md)   | Leads, quotations, messaging, notifications and media                        | Accepted |
| [0010](0010-seller-workspace.md)                | Seller workspace (onboarding, own catalogue) and saved items                 | Accepted |
| [0011](0011-web-client-data.md)                 | Client-side data in the web app (BFF proxy + TanStack Query)                 | Accepted |
| [0012](0012-admin-back-office.md)               | Admin back office (moderation, CMS, users)                                   | Accepted |
| [0013](0013-staging-on-a-vps.md)                | Staging on one VPS: Compose, Caddy, CD, backups, Sentry                      | Accepted |
| [0014](0014-payments-plans-credits.md)          | Payments, plans, lead credits and GST invoices                               | Accepted |
| [0015](0015-plan-visibility-monthly-credits.md) | Plan visibility (tiers, featuring, search boost, badges) and monthly credits | Accepted |
| [0016](0016-seller-analytics-lead-matching.md)  | Seller analytics and lead matching                                           | Accepted |
| [0017](0017-seller-site-engine.md)              | Seller site engine (white-label websites)                                    | Accepted |
| [0018](0018-seller-site-editor.md)              | Seller site editor ("My Website")                                            | Accepted |
| [0019](0019-custom-domains-and-tls.md)          | Custom domains and on-demand TLS                                             | Accepted |
| [0020](0020-meilisearch-search.md)              | Meilisearch for search, with PostgreSQL as the fallback                      | Accepted |
| [0021](0021-live-chat.md)                       | Live chat over Socket.io                                                     | Accepted |
| [0022](0022-bulk-product-upload.md)             | Bulk product upload from CSV and Excel                                       | Accepted |
| [0023](0023-language-currency-pwa.md)           | Hindi and English, display currencies and an installable app                 | Accepted |
| [0024](0024-production-deploy.md)               | Production deploy from release tags, with one approval                       | Accepted |
| [0025](0025-bulk-upload-photos-and-updates.md)  | Bulk upload: photo links and updating existing products                      | Accepted |
| [0026](0026-exporter-flipbooks.md)              | Exporter flipbooks: animated catalogue with sound, PDF import and sharing    | Accepted |
| [0027](0027-mobile-app.md)                      | iOS and Android app with Expo (React Native)                                 | Accepted |
| [0028](0028-smart-telecrm.md)                   | Smart TeleCRM inside the admin panel                                         | Accepted |
| [0029](0029-telecrm-workflow.md)                | Smart TeleCRM workflow: profile, calls, follow-ups, assignment and team      | Accepted |

Template: copy `0001`, keep the headings (Context, Decision, Consequences).
