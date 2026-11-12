# ADR-0018: Seller site editor ("My Website")

- **Status:** Accepted. Custom domains and SSL are in [ADR-0019](0019-custom-domains-and-tls.md).
- **Date:** 2026-11-15
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

[ADR-0017](0017-seller-site-engine.md) renders a seller's site from their company data and a validated `themeConfig`, but until now only the seed could set it. Sellers need to do this themselves:

- Choose a template and brand colours.
- Edit banners, section order, certificates, gallery, contact visibility, social links, SEO text and analytics ID.
- Claim a subdomain.
- Preview the result, then publish or unpublish.

## Decision

### API (`seller` tag, role SELLER)

| Endpoint                      | Purpose                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /seller/site`            | Theme, address, state, `canPublish` and the list of `blockers`, plus the template catalogue |
| `PATCH /seller/site`          | Save any part of the theme and/or the subdomain                                             |
| `POST /seller/site/publish`   | Go live. Refused with `SITE_CANNOT_PUBLISH` while a blocker remains                         |
| `POST /seller/site/unpublish` | Take the site offline (visitors see the placeholder)                                        |
| `GET /seller/site/preview`    | The site content as visitors will see it, in any state                                      |

- **Partial updates that really are partial.** Zod's `.partial()` still refills defaults, which would silently reset every field the seller did not touch. `updateSiteSchema` therefore strips each default and makes the field optional. `tagline` and `gaId` accept `null` to clear.
- **Merging.**
  - The body is merged into the saved theme.
  - A new template without an explicit version starts on its latest one.
  - An unknown template version is rejected.
  - Section lists are de-duplicated.
- **Publish blockers.** Three things must be true: the company is approved, the plan tier is at least Silver, and a subdomain has been chosen. The same rules produce `canPublish`, `blockers` and the refusal, and the editor links each blocker to where it is fixed.
- **Subdomain.**
  - It is validated (3 to 40 characters, letters, digits and hyphens, not reserved) and unique, with the database constraint as the final arbiter (`SUBDOMAIN_TAKEN`).
  - It can change only while the site is **not published** (`SUBDOMAIN_LOCKED`), so a live address never changes under customers' feet.
  - A suggestion is derived from the company slug.
- **Cache.** Every save, publish and unpublish calls `SitesService.forget()` for the old and new hosts, so the API's host resolution is fresh at once.

### Web

- **Editor** at `/seller/website`.
  - Panels: status and publish, address, template, brand, banners, section order, certificates, gallery, contact, social, SEO.
  - A sticky save bar shows unsaved and error state.
  - Publishing is disabled while there are unsaved changes, so what goes live is what was previewed.
  - Colours use the native colour input plus a hex field, so no new dependency was needed.
  - Reordering uses move up and move down buttons, which work with keyboard and screen readers.
  - Banners, certificates and gallery photos upload through the existing Cloudinary uploader.
  - The draft is validated with the same shared schema before sending; server errors map back to fields.
- **Preview.**
  - `/seller/website/preview` renders the saved site's home page with the seller's real template. It is a bare layout (the `(preview)` route group) so no marketplace header appears.
  - The page is `inert`: links are switched off, because the other pages exist only once live.
  - The editor shows it in an iframe laid out at a real 1280 px or 390 px width and scaled to fit, so responsive breakpoints match a real visitor's. On narrower screens a button opens it in a new tab.
  - The preview shows the **saved** theme. Unsaved edits appear after saving. This keeps the preview identical to the real renderer without a second draft pipeline.
- **Shared rendering.** The home page body moved to `SiteHome`, used by both the live site and the preview, so they cannot drift.
- **Web cache.** A server action, `revalidateMySite`, calls `revalidateTag('site:<host>')` after every change. It derives the hosts from the signed-in seller's own site, never from the request, so nobody can purge another seller's cache.

## Consequences

- **A saved change affects a published site immediately.** Save is also "update live site". A separate draft and published copy would need versioned theme storage; it is a reasonable later addition if sellers ask for it.
- **Change latency.** The web app's cache is cleared at once. The middleware's 60-second per-instance memo can still serve an old host-to-site resolution for up to a minute (only a template or publish change is affected).
- **Fonts.** The brief lists a font setting. Fonts are not in the theme yet; the three templates fix their typography, which keeps sites consistent and fast. It can be added as another optional field.
- **Not covered here.** Custom domains (CNAME and TXT records, verification job, SSL) are the next part of Phase 4.
