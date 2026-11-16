# ADR-0022: Bulk product upload from CSV and Excel

- **Status:** Accepted
- **Date:** 2026-11-17
- **Hat:** System architect + Software engineer + UI/UX designer

## Context

Sellers with hundreds of products cannot add them one form at a time. The brief asks for "bulk upload via a CSV/Excel template". The upload must follow the same rules as adding a product by hand (plan limits, category rules, unique slugs), work for the Android app too, and tell the seller exactly which rows are wrong.

## Decision

### The client reads the file; the API receives JSON rows

- **The browser parses the spreadsheet** with `papaparse` (CSV) and `exceljs` (.xlsx), both loaded on demand so no other page pays for them. Both were approved as additions to the stack.
- **The API accepts `POST /seller/products/import`** with up to 200 rows, each an object keyed by the template's column names. No file crosses the BFF proxy (which forwards text bodies only) or the API, so there is no multipart handling, no virus-scan question and no file storage.
- **Android uses the same endpoint.** It reads its own file picker's output (or a CSV) and sends rows. The row rules live in `packages/shared/src/schemas/bulk-products.ts`, which is the spec for the Kotlin client.
- **Files over 200 rows are split by the client** into several requests and the answers are merged. The file limit is 1,000 rows and 2 MB, above any plan's product limit.

### Validate first, then create

- `dryRun: true` (the default) validates every row and creates nothing. The seller sees how many rows are ready and, for each bad row, which column is wrong and why.
- `dryRun: false` creates the valid rows and reports the rest. Bad rows never block good ones.
- **Rows go through `SellerProductsService.create`**, the same code as the single-product form. Plan limits, category rules and slug generation cannot drift. The dry run adds two checks of its own: a repeated product name inside the file, and the plan's remaining product slots.
- **Everything arrives as a draft, without images** (_photo links are added by [ADR-0025](0025-bulk-upload-photos-and-updates.md)_). Photos need Cloudinary uploads, which a spreadsheet cannot carry, and publishing has its own entitlement and moderation rules ([ADR-0010](0010-seller-workspace.md), [ADR-0014](0014-payments-plans-credits.md)). The seller opens each draft, adds photos and publishes.

### The template

Columns: `name`, `category`, `type`, `description`, `price_min`, `price_max`, `price_unit`, `moq`, `moq_unit`, `brand`, `specifications`.

- **Category** is a subcategory name, its slug, or `Parent > Name` when two share a name. An unknown or ambiguous category is a row error that says how to fix it.
- **Specifications** are `Label: Value; Label: Value`.
- **Numbers** accept `₹`, commas and `Rs.`, because sellers paste prices from other tools.
- **Header spellings** such as "Product Name", "Min Price" and "MOQ" map to the canonical columns; unknown columns are ignored.
- The Excel template has three sheets: Products (headers and two examples), Categories (the names this seller can use, with suggested specification labels) and How to fill.

### Synchronous, in the API

Rows are created one by one in the request. 200 rows take a few seconds and the endpoint is throttled (20 requests per minute), so it does not need the worker. If catalogues of thousands of rows become common, move creation to a BullMQ job and poll for progress; the request and result shapes would not change.

## Consequences

- **A failure part-way leaves earlier rows created.** The seller is told so. There is no idempotency key, so a retry after a network error can add duplicates; the UI disables the button while a request runs and tells the seller to check the drafts list after an error.
- **Duplicate detection is per request.** A name repeated across two chunks of a very large file is not caught. Names are not unique in the data model, so this is a convenience, not a rule.
- **Updating existing products is not supported.** The upload only creates. _Superseded: [ADR-0025](0025-bulk-upload-photos-and-updates.md) adds updates (an `id` column and a product export) and photo links._
- **Verified here:** unit tests for the row rules, the API service (fake products service) and the spreadsheet helpers. Not verified: a real browser reading a real `.xlsx` from Excel or Google Sheets, and the full path against a database.
