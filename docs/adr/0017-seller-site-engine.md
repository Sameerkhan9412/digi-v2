# ADR-0017: Seller site engine (white-label websites)

- **Status:** Accepted. The theme editor is in [ADR-0018](0018-seller-site-editor.md); domain connection, verification and SSL follow.
- **Date:** 2026-11-15
- **Hat:** System architect + Software engineer + DevOps engineer + UI/UX designer

## Context

Sellers get a branded business website, generated from their Digimart 360 company and product data:

- **No duplicate content entry.**
- **Two addresses:** `{subdomain}.digimart360.com`, or their own domain.
- **One deployment:** a single Next.js app serves the marketplace and every seller site.
- **Templates:** three to start, Classic Industrial, Modern Minimal and Export Pro, each with a v1. They share the page set: Home, Products by category, Product detail, About, Contact, and an optional Gallery.
- **Leads stay on the platform.**
- **SEO:** each site gets its own metadata, sitemap, robots.txt and canonical URLs.
- **Branding:** "Powered by Digimart 360" appears below Platinum.
- **Placeholders:** unpublished or expired-plan sites show a friendly placeholder.

## Decision

### Routing: one app, routed by host

- **Middleware** reads `Host`:
  - The marketplace host, its `www.` twin, the sites root domain, `localhost`, IPs and single-label container names are the **marketplace**.
  - **Anything else is a seller site.**
  - The rules live in `lib/sites/hosts.ts` and are unit-tested.
- **Site requests:**
  1. The middleware calls `GET /api/v1/sites/resolve?host=`, which the API caches in Redis for 5 minutes (unknown hosts for 60 seconds). The middleware also keeps a 60-second in-memory memo per instance.
  2. If the host is not the site's `canonicalHost`, it sends a **308 redirect** to it. This covers an old subdomain once a custom domain is verified, and the bare/www twin.
  3. Otherwise it **rewrites** to `/_sites/<host>/…`. The folder is `app/%5Fsites`, because a plain `_sites` folder is private in the App Router; `%5F` is the documented escape.
- **Every path on a seller host is rewritten**, `robots.txt`, `sitemap.xml` and `/api/*` included, so nothing of the marketplace (session cookies, the BFF, auth routes) is reachable on a seller's domain.
- **On the marketplace host,** `/_sites/*` returns 404.
- **Resolution states:**
  - `LIVE` requires all of: company approved, `siteStatus = PUBLISHED`, and a paid plan in force (`planTier ≥ 1`, Silver).
  - Otherwise the state is `SUSPENDED`, `UNPUBLISHED` or `PLAN_EXPIRED`.
  - The plan tier is the denormalised `Company.planTier`, which the daily billing job lowers when a term ends. So an expired site becomes a placeholder within a day plus the 5-minute cache.
  - `poweredBy` is true below Platinum.
- **Hosts:**
  - **Subdomains** resolve directly; reserved labels (`www`, `api`, `admin`, …) never resolve.
  - **Custom domains** resolve only once `domainVerifiedAt` is set, and also answer on their bare/www twin.

### Data: the marketplace data, shaped for templates

- **`GET /sites/content?host=`** (live sites only) returns, in one call:
  - the profile and credentials;
  - the contact details, which follow the theme's show/hide switches and are **not masked**, because it is the seller's own site;
  - categories with counts and up to 8 featured products;
  - hero slides with image size variants (theme banners, else the company banner);
  - the gallery (extra photos, then product photos) and every product slug for the sitemap.
- **Product lists** reuse `GET /companies/{slug}/products`. **Product detail** reuses `GET /products/{slug}`; the web app shows it only if `product.company.slug` matches the site, otherwise a 404.
- **Web caching:** the Next.js data cache, 5 minutes, tagged `site:<host>`, so the theme editor can revalidate a site the moment it is saved.
- **`Company.themeConfig`** is validated by `themeConfigSchema` in `@digimart/shared`:
  - **Fields:** template and version, colours, hero banners, tagline, section order, gallery, certificates, contact switches, social links, SEO, and a GA4 id.
  - **Defaults:** every field has one, so `{}` is a valid theme.
  - **Invalid stored config** falls back to defaults rather than breaking the site; the editor validates on write.
  - **Images must be Cloudinary uploads,** as they are everywhere else.
- **Certificates:** there is no certificates field on the company. The "Certifications and credentials" section is built from verified facts the platform already holds:
  - verified supplier, GST verified or registered, IEC, years in business, buyer rating;
  - plus optional uploaded certificates in the theme.

### Templates: shared pages, swappable looks

- **Pages own behaviour; templates own the look.** The pages (`app/%5Fsites/[host]/…`) own data, SEO and behaviour. A template (`components/sites/templates/<id>.tsx`) supplies only visual parts:
  - Shell (header, nav, footer), Hero, Heading, ProductCard, Categories and ContactCta;
  - panel, section and grid classes;
  - optional extra home sections.
- **Registry:** `registry.ts` maps `template × version`. A v2 is added beside its v1, so live sites keep their look until the seller switches.
- **The three templates:**
  - **Classic Industrial:** navy contact bar, raised header with uppercase navigation, full-width slider, headings with a brand rule.
  - **Modern Minimal:** flat and airy, split hero, centred light headings, borderless cards, category chips.
  - **Export Pro:** exporter credentials strip, hero with key figures, an export-markets band, MOQ-led product cards, a bulk/export call to action.
- **Colours:**
  - Each site sets `--color-brand` and `--color-accent` from its theme.
  - The `-strong` variants, used for text, links and white-text buttons, are darkened automatically until they reach 4.5:1 on the surface (`siteColorVars`, tested). **No seller colour choice can make a site fail WCAG AA.**
  - All templates use the neumorphic tokens and components of `@digimart/ui`.
- **Accessibility:**
  - Every page has one `h1`; the skip link targets `main#main`.
  - Navigation marks the current page; the mobile menu is a disclosure button.
  - The hero slider keeps its pause control and honours reduced motion.

### Leads, SEO and placeholders

- **Enquiries:**
  - Site forms post to a server action. It takes the host from the request, never from the form, and calls `POST /api/v1/sites/enquiries`.
  - That creates a normal `Enquiry` with `source = WEBSITE` through `EnquiriesService.create`, so it counts in analytics, gets a thread and notifies the seller ("New enquiry from your website").
  - A product from another seller is refused (404).
  - Same validation, honeypot and rate limit (5 per minute per IP) as marketplace enquiries.
- **SEO:**
  - `generateMetadata` per page, with `metadataBase` set to the site's own origin.
  - Canonical URLs on the canonical host; Open Graph with the site's name and images; the logo as favicon.
  - Organization, Product and BreadcrumbList JSON-LD pointing at the site.
  - Its own `robots.txt` (crawlable only when live) and `sitemap.xml` (home, products, categories, every product, about, contact, gallery).
- **Placeholders:** a non-live site renders a friendly page with `noindex`. For unpublished or expired sites, it links to the seller's marketplace profile so buyers can still reach them. Unknown hosts get a "no website here" page linking to Digimart 360.

## Consequences

- **Change latency.** A change to plan, publish state or domain reaches a site within the 5-minute cache plus the 60-second middleware memo. `SitesService.forget()` and the `site:<host>` tag are ready for the editor and domain flow to clear both at once.
- **Duplicate listings.** A product appears on the marketplace and on the seller's site, each with its own canonical URL. This is intended: the seller's site should rank for the seller's brand.
- **Infrastructure still needed.** Subdomains need wildcard DNS and a wildcard certificate, and custom domains need on-demand TLS. The next part of Phase 4 adds them behind a `DomainProvider`, with Caddy on-demand TLS on the VPS. Until then, staging serves sites only where DNS and certificates exist.
- **Analytics gap.** Site page views are not yet counted in seller analytics, though enquiries are.
