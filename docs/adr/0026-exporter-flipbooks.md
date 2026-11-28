# ADR-0026: Exporter flipbooks

- **Status:** Accepted
- **Date:** 2026-11-28
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Exporters send brochures to overseas buyers. A PDF is static and often large. Sellers asked for an animated catalogue they can customise, with page-turn sound, that they can share by link, embed on their own site and print as a QR code.

## Decision

- **One flipbook per company** (`Flipbook`: title, `status` DRAFT or PUBLISHED, `pages` and `config` as JSON). Both JSON fields are validated by the shared Zod schemas on write and parsed tolerantly on read, so a bad stored page is dropped and a bad config falls back to defaults.
- **Pages** are typed: cover, text, products (up to 4 per page, picked from the company's own products), image and contact. Pages can be built automatically from the catalogue (`POST /seller/flipbook/auto-pages`, not saved), imported from a PDF, or added by hand. The saved flipbook is the draft; publishing flips the status. Up to 40 pages.
- **PDFs are converted in the browser** with `pdfjs-dist`, loaded only when the exporter imports a PDF. Each page becomes a JPEG (about 1100 px wide) uploaded to Cloudinary as a normal image, so no server-side conversion or new worker job is needed. Up to 30 PDF pages.
- **Plan gate: Export Package (Gold, tier 2) and above**, checked on save and publish, and again when a flipbook is served, so a lapsed plan takes the flipbook offline. `FLIPBOOK_RULES.MIN_TIER` is the one place to change it.
- **Images and music must be the seller's own uploads** (`MediaService.isOwnedUpload`), and product pages may only use the company's own products. Music uploads use a new media purpose, `audio` (mp3, m4a, ogg, wav, 5 MB), delivered through Cloudinary's video resource type.
- **The page turn is our own CSS 3D transform**, with no flip library: a two-page spread on screens 720 px and wider, a single page on phones, and sizes in container-query units so a page looks the same at any size. `prefers-reduced-motion` removes the animation.
- **Sound is generated in the browser** with the Web Audio API: page-turn sounds are shaped noise (paper, soft, book), and the built-in background tracks (calm, warm, bright) are slow generative chords. Nothing is downloaded except an exporter's own music file. Nothing plays until the visitor taps or presses a key, and the speaker button turns it all off.
- **Public delivery:** `GET /flipbooks/:slug` (published flipbooks of approved companies only), the page `/flipbook/<slug>`, and `/flipbook/<slug>/embed` (no header or footer, for an iframe). Contact details are not part of the response: the contact page sends visitors to the company page to enquire, so the masking rule for signed-out visitors holds.
- **Sharing:** link, embed code and a QR code made in the browser with `qrcode` (loaded only in the share panel).

## Consequences

- Two new small dependencies in the web app (`pdfjs-dist`, `qrcode`), both loaded on demand.
- A published flipbook's product list is resolved at read time, so sold-out or unpublished products disappear from their pages by themselves; page images are fixed copies.
- Views and analytics are not recorded yet. A view counter and enquiry attribution can follow.
