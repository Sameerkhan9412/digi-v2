# ADR-0023: Hindi and English, display currencies and an installable app

- **Status:** Accepted
- **Date:** 2026-11-17
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Phase 5 asks for Hindi and English, multi-currency and a PWA. Buyers include Hindi speakers and overseas importers; many sellers are on phones with patchy connections. The site already routes by host for seller sites ([ADR-0017](0017-seller-site-engine.md)), so any change to URLs must not disturb that.

## Decision

### Language: `next-intl`, chosen by cookie, no URL prefix

- **`next-intl`** (approved) provides message catalogues, ICU placeholders and server and client helpers. Catalogues are `apps/web/messages/en.json` and `hi.json`.
- **The language is a `locale` cookie**, falling back to the browser's `Accept-Language`, then English. URLs are unchanged: no `/hi/...` prefix, no middleware rewrite, no change to seller-site routing or existing links.
- **A picker in the top strip and the mobile drawer** saves the choice through `POST /api/preferences` (same-origin only) and refreshes the page.
- **Hindi text** uses Noto Sans Devanagari as a fallback font. Its subset is fetched only when a page contains Devanagari.
- **A test keeps the catalogues in step:** same keys, same placeholders, no empty strings, and Hindi actually differs from English.
- **What is translated:** the shell (top strip, navbar, search, category bar, mobile bar and drawer, account menu, footer), the homepage section headings, the price line on product pages and the offline page. **The rest of the interface is still English.** Pages are converted by moving strings into the catalogues, section by section; nothing else needs to change to add a page.
- **User content is not translated.** Product names, descriptions and banners stay as sellers and admins wrote them. Search already understands Hindi queries through Meilisearch synonyms ([ADR-0020](0020-meilisearch-search.md)).

### Currency: display only, in INR at the till

- **Prices are stored, quoted, invoiced and paid in INR.** Nothing about money changes in the API or the database.
- **A `currency` cookie** (INR, USD, EUR, GBP, AED) makes product cards show an indicative conversion, "≈ $1.14 – $1.32 / Kg". The product page keeps the INR price and adds "≈ … (indicative)" beneath it. Quotations, billing, the seller dashboard and seller sites stay in INR.
- **Rates are a reference table** in `packages/shared/src/currency.ts`, overridable per deployment with the web app's `FX_RATES` environment variable (for example `{"USD":0.0115}`). Bad or unknown values are ignored.
- **There is no live exchange-rate feed.** That needs a provider choice and a refresh job; until then the rates are labelled indicative and someone must update them.
- **Structured data and page titles stay in INR**, the currency of the offer.

### PWA: installable, with a safe offline page

- **Manifest** (`/manifest.webmanifest`) with icons generated from the real logo file on the surface colour, including a maskable icon, and shortcuts for Post Requirement, Messages and Buy Leads.
- **Service worker** (`/sw.js`, hand-written, no dependency). It does only two things: cache hashed build assets (`/_next/static`) permanently, and show `/offline` when a page cannot be fetched. It stores **no pages and no API responses**: pages carry the signed-in header, language and currency, and caching them would risk showing one person's page to another or serving stale prices.
- **Registered in production only**, and only in the marketplace shell, so seller sites and local development are unaffected.

## Consequences

- **No separately indexable Hindi URLs.** Search engines see the language their crawler asks for (English by default). Hindi SEO would need `/hi` routes and `hreflang`; that is a larger change and was left out deliberately.
- **Pages read cookies, so they render per request.** Most were already dynamic; API data is still cached through the fetch cache.
- **The currency preview is approximate** and can differ from what an overseas buyer's bank charges. The UI says so.
- **"Installable" is not "works offline".** A visitor offline gets the offline page, not cached listings. Offline browsing of the catalogue is possible later with care for per-user content.
- **Android** will reuse the catalogues' wording and the conversion rule; `currency.ts` is the spec for the Kotlin client.
- **Verified here:** unit tests for currency and language helpers and the catalogues, and the production build. **Not verified:** a real phone installing the app, the service worker in a browser, and a native Hindi reader's review of the translations. Please have one read `hi.json`.
