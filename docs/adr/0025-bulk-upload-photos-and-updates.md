# ADR-0025: Bulk upload: photo links and updating existing products

- **Status:** Accepted
- **Date:** 2026-11-17
- **Hat:** System architect + Software engineer

## Context

[ADR-0022](0022-bulk-product-upload.md) shipped bulk upload with two named gaps: every product arrived as a draft **without photos**, and the upload could only **create**. Sellers with hundreds of products had to open each draft to add photos, and could not fix a price or description across many products without editing them one by one.

## Decision

### Photos come as links, fetched by Cloudinary

- A new optional column **`image_urls`**: public `https` links separated by `|` (also `;` or white space), up to 6 per product. The API checks the shape of each link (https, no login in the URL, a real public host name, no IP address, `localhost` or internal name, at most 500 characters). Bad links are a row error and the row is not saved.
- After a row is saved, the API queues **`product.images-import`** on the existing media queue. The **worker asks Cloudinary to fetch each link** into the seller's folder (`<root>/companies/<companyId>/products/`) with a signed upload (`file` = the link, formats `jpg, jpeg, png, webp`) and creates the `ProductImage` rows after the photos the product already has.
- **Our servers never connect to a seller-supplied address.** Cloudinary does the fetching, so a link to an internal service gets no further than Cloudinary's own network. The shape check is a first filter, not the only defence.
- **Safe to retry.** The Cloudinary public id is derived from the link (a hash), so an image that already arrived is skipped on a retry and never doubled. A link Cloudinary refuses (not an image, not found, over 5 MB: any 4xx except 429) is not retried; a passing fault (network, 5xx, 429) throws and BullMQ retries the job.
- **The seller is told.** If some links were refused, or the job ran out of retries, or image storage is not configured, an in-app notification (type `SYSTEM`) says so and links to the product. A queue outage at upload time keeps the saved product and shows a warning on that row.
- The product is touched after photos arrive so the search index (ADR-0020) picks it up again.
- The photo limit is the product's (10). Links beyond it are counted as refused.

### Updating: export, edit, upload again

- **`GET /seller/product-export?page=`** returns the seller's products as rows in the upload's column layout, oldest first, 50 per page, with the product `id` and a read-only `status`. `category` is written `Parent > Name` so it always resolves.
- **A row with an `id` updates that product; a row without one creates a new product.** The id must be one of the seller's own products (checked in one query before anything is saved). The same id twice in a file is an error on the second row.
- **Only filled-in columns change.** A blank cell leaves the product as it is. The cost is that a value cannot be cleared by upload; clear it in the product form.
- **Updates go through `SellerProductsService.update`**, the same code as the edit form, so the price rule, category rule and ownership check are not duplicated. An upload **never publishes, unpublishes or removes photos**, and an update does not use a plan slot.
- `image_urls` on an existing product **adds** photos. The export leaves `image_urls` empty on purpose, so uploading an export unchanged does not re-fetch photos the product already has.
- The result gains `updated`, and each row an `action` (`create` or `update`) and a `photos` count. Row `status` gains `updated`.

### The web page

"Get a file" offers the template for new products and **Download my products** (.xlsx or CSV) for changes. The file holds at most 1,000 products (the upload limit); the seller is told if more exist. The review step says "3 new products and 2 updates", and the result page lists photo links being fetched and any warnings.

## Consequences

- **Cloudinary must be configured for photos.** Without credentials the worker tells the seller that photo import is unavailable and the products stay as saved. The seller can still add photos by hand.
- **Photos arrive after the upload**, usually within seconds, so the Products list can show a new draft without a cover for a moment.
- **No bulk delete, and no clearing a field.** Both are deliberate: one wrong cell must not wipe data.
- **Links must be direct image addresses.** A Google Drive or Dropbox share page is not an image; Cloudinary refuses it and the seller is notified. The template notes say so.
- **Export is capped** by the 1,000-row file limit and the API's page depth (2,000 offset). A seller with more products edits them in more than one pass today; a filter on the export (by category or status) is the natural next step.
- The row contract is still the spec for the Android client: it uses the same endpoints and column names.

## Verified and not verified

Verified: row rules (shared tests), the service (API unit tests), the full import, export and update path against a real PostgreSQL (e2e), the worker's import with a fake Cloudinary (unit tests) and the page helpers (web tests).

**Not verified:** a real Cloudinary fetch of a real link (no credentials were available here), a real browser downloading and re-uploading an `.xlsx` from Excel or Google Sheets, and the in-app notification on screen. The staging checklist covers these.
