# Runbook: staging verification for Phase 5

Phase 5 was built and unit-tested without Docker, a database or a browser. This runbook lists everything that could not be checked there, so a person can do it on staging in about **90 minutes**. Work top to bottom: later sections assume the earlier ones passed.

Design notes: [ADR-0020](../adr/0020-meilisearch-search.md) (search), [ADR-0021](../adr/0021-live-chat.md) (chat), [ADR-0022](../adr/0022-bulk-product-upload.md) and [ADR-0025](../adr/0025-bulk-upload-photos-and-updates.md) (bulk upload), [ADR-0023](../adr/0023-language-currency-pwa.md) (language, currency, PWA). Deploying and rollback: [deploy.md](deploy.md).

Mark each box. For anything that fails, write down the step, what you saw, the time, and the `requestId` from the browser's Network tab or the API log, then stop that section and report it.

## 0. Before you start

**Prerequisites**

- [ ] The PR is merged into `develop` and the **Deploy staging** workflow is green, including smoke tests.
- [ ] The workflow ran with **seed** ticked at least once, so demo data exists (deploy.md step 9).
- [ ] The GitHub environment secret `MEILI_MASTER_KEY` is set (16+ characters) and the workflow was re-run after it was added (deploy.md section 5b).
- [ ] The Phase 4 migration is applied. Check: `bin/dc --profile tools run --rm migrate` applies anything pending and prints "No pending migrations to apply" when the database is current.
- [ ] `bin/dc ps` shows `api`, `web`, `worker`, `redis`, `postgres` and `meilisearch` running.

**Accounts** (sign in by email OTP; codes are at `https://staging.yourdomain.com/_mail/`, login `qa`):

| Who          | Email                                                       |
| ------------ | ----------------------------------------------------------- |
| Admin        | `admin@digimart360.example`                                 |
| Seller A     | `owner@<a-company-slug>.example` (pick any approved seller) |
| Seller B     | another approved seller, for the two-user chat test         |
| Buyer        | `priya.sharma@buyer.example`                                |
| Not approved | `owner@jodhpur-wood-arts.example`                           |

Open two **separate browser profiles** (or one normal and one private window) so two people can be signed in at once. Use a phone for section 6.

Define these on your terminal for the commands below:

```bash
ssh deploy@<server-ip>
cd /opt/digimart
```

## 1. Search: Meilisearch (ADR-0020)

### 1.1 The index is filled

- [ ] `bin/dc logs worker | grep -i "search"` shows the indexes being created and a sync run.
- [ ] Rebuild once from scratch: `bin/dc exec worker node dist/search/reindex.cli.js`, then wait for "Search index rebuilt" in `bin/dc logs -f worker`.
- [ ] Document counts match the database. Compare the two numbers for each index:

```bash
bin/dc exec -T meilisearch sh -c 'wget -qO- --header "Authorization: Bearer $MEILI_MASTER_KEY" http://localhost:7700/stats' | head -c 600
bin/dc exec -T postgres psql -U digimart -d digimart -c "select count(*) from \"Product\" p join \"Company\" c on c.id = p.\"companyId\" where p.status = 'ACTIVE' and c.status = 'APPROVED';"
```

Expect the `products` index to equal that count (public products only). The unapproved Jodhpur company's products must **not** be in the index.

### 1.2 Search quality

On the homepage search box (type **Products/Services**):

- [ ] A misspelling still finds the product: `sarre`, `cemant`, `hdp granules`.
- [ ] Hindi finds English listings through synonyms: `साड़ी` finds sarees, `सीमेंट` finds cement, `पंप` finds pumps, `कपड़ा` finds fabrics and textiles.
- [ ] Romanised Hindi works: `kapda`, `dhaga`.
- [ ] Companies tab: search a company name with one wrong letter.
- [ ] Buy Leads tab: results show only open requirements.
- [ ] Filters still work with a query: city, verified only, exporter only, price range, sort by price.
- [ ] Suggestions appear after two characters in the navbar search.
- [ ] A premium seller's product ranks ahead of an otherwise identical free seller's product, but a clearly better text match still wins (the plan boost is only a tie-breaker).

### 1.3 Freshness

- [ ] As Seller A, publish a new product named `Zebra Test Widget`. Within **two minutes** it appears in search for `zebra widget`.
- [ ] Unpublish it. Within two minutes it disappears.
- [ ] As Admin, reject the product, or block its company. It disappears within two minutes.
- [ ] Rename Seller A's company in the profile. Search for the new name finds the company, and the company's products still appear.

### 1.4 Fallback

- [ ] `bin/dc stop meilisearch`, then search: results still appear (from PostgreSQL), perhaps without typo tolerance. `bin/dc logs api | grep -i meilisearch` shows "using PostgreSQL" once, not on every request (30-second cool-off).
- [ ] `bin/dc start meilisearch`: within about a minute search is served by Meilisearch again (typos work again).
- [ ] No search request ever returned a 5xx during the outage (check the Network tab).

## 2. Live chat (ADR-0021)

Needs a buyer and a seller signed in at the same time, in two browser profiles. Use Buyer (profile 1) and Seller A (profile 2).

### 2.1 Connection

- [ ] Both profiles: DevTools → Network → **WS** shows a connection to `/api/v1/socket/` with status **101 Switching Protocols** and stays open.
- [ ] `curl -sI https://api.staging.yourdomain.com/api/v1/socket/` does not return a 502 (a 400 from Socket.io is fine).
- [ ] Signed out, no WebSocket is opened.
- [ ] In `bin/dc logs api` there is no repeated "REALTIME_UNAVAILABLE" or ticket error.

### 2.2 Messaging

Buyer: open a seller's product and send an enquiry. Seller: open **Messages**.

- [ ] The seller's navbar unread badge rises **without a page refresh**, and the new thread appears in the list.
- [ ] Seller opens the thread and replies. The reply appears in the buyer's open thread within a second, and the buyer's badge updates if the thread is closed.
- [ ] While the seller types, the buyer sees "X is typing…", which disappears about four seconds after the seller stops.
- [ ] When the seller opens the thread, the buyer's sent messages show as **read**.
- [ ] Send a quotation from the seller: the buyer sees the message live. Accept or decline it as the buyer: the seller sees the note live.
- [ ] Open the same account on a second device or tab: a message sent from one appears in the other.
- [ ] Send a message with an attachment: it shows live and downloads.
- [ ] A third user (Seller B) who is **not** in the thread receives nothing. In their WS frames there is no `message:new` for this thread.

### 2.3 Resilience

- [ ] Turn the buyer's network off for 30 seconds, send a reply as the seller, turn the network back on. The buyer's thread catches up on reconnect (within the 15-second poll at most) and no message is duplicated.
- [ ] `bin/dc restart api`: both browsers reconnect on their own within about 30 seconds and chat works again.
- [ ] Block the buyer in **Admin → Users**. Their socket is dropped on the next event, and reconnecting is refused. Unblock them afterwards.
- [ ] Paste 40 typing events quickly (hold a key in the box). The page does not freeze and no error toast appears (the server ignores the excess).

### 2.4 Two API instances (Redis adapter)

Staging runs one API container, so scale it up to prove messages cross instances:

```bash
bin/dc up -d --scale api=2 --no-recreate
bin/dc ps api   # two containers
```

- [ ] Open the chat in both profiles several times (reload to land on different instances). Send messages both ways. Every message arrives live regardless of which instance each person is connected to.
- [ ] `bin/dc exec redis redis-cli pubsub channels '*socket.io*'` lists adapter channels.
- [ ] Put it back: `bin/dc up -d --scale api=1 --no-recreate`.

> Caddy balances across the two containers by DNS. If it pins everyone to one container, test with two profiles until they land on different ones, or check `bin/dc logs api` for which container logs each connection.

## 3. Bulk product upload (ADR-0022, ADR-0025)

Sign in as Seller A. Go to **Seller → Products → Bulk upload**.

### 3.1 Templates

- [ ] **Excel template** downloads and opens in **Microsoft Excel** and in **Google Sheets** with three sheets: Products, Categories, How to fill. The Categories sheet lists the real subcategory names.
- [ ] **CSV template** downloads and opens in Excel with the columns intact and non-English text (try adding `साड़ी` in a description) shown correctly.

### 3.2 A good file

Fill the Excel template with five products: three goods and two services, with prices, MOQ and specifications such as `Material: Cotton; Colour: Red`. Use category names, one slug, and one `Parent > Name` form. Save as `.xlsx`.

- [ ] Upload. The page reports 5 rows ready, 0 problems.
- [ ] Confirm. The 5 products appear under **Products → Drafts**, no photos, correct category, price, MOQ and specifications.
- [ ] Open one draft, add a photo, publish. It goes live and appears in search within two minutes.

### 3.3 A bad file

Make a file with these rows, one problem each, plus one good row:

| Row | Problem                                                            |
| --- | ------------------------------------------------------------------ |
| 1   | no name                                                            |
| 2   | category `Rockets`                                                 |
| 3   | a category name shared by two parents (if the seed has none, skip) |
| 4   | `price_min` 500, `price_max` 100                                   |
| 5   | `moq` 2.5                                                          |
| 6   | specifications written as `Material HDPE` (no colon)               |
| 7   | the same name as row 8                                             |
| 8   | a good row                                                         |

- [ ] Each bad row lists its own message naming the column. The row numbers shown match the numbers in the spreadsheet (header is row 1).
- [ ] Confirm adds only the good rows. Nothing from the bad rows was created.

### 3.4 Formats and limits

- [ ] A `.csv` saved by Excel (with commas inside quoted cells) imports correctly.
- [ ] A file saved as `.xls` is refused with the "save as .xlsx" message.
- [ ] A file over 2 MB is refused.
- [ ] A 250-row file is checked in two requests and shows one combined result with continuous row numbers.
- [ ] Prices written as `₹ 1,20,000` or `Rs. 450` are accepted.
- [ ] Plan limit: on the Free plan (25 products) upload a file that would exceed the remaining slots. The page warns "Your plan has room for N more", the extra rows are marked as over the limit, and confirming adds only N.
- [ ] Double-click the **Save** button quickly: only one batch is saved (the button is disabled while running).

### 3.5 Photo links (needs real Cloudinary credentials on the API and the worker)

Add an `image_urls` cell to two rows: one with two direct links to real JPG or PNG files (any public image host), one with a link to a normal web page (for example a Google Drive "share" page).

- [ ] The review step says "N photo links will be fetched after the upload".
- [ ] After confirming, the product with real links shows both photos on its edit page within a minute, in the order of the links, and the first is the cover.
- [ ] The bad link produces an in-app notification ("Some photos could not be imported for ...") with a link to the product. The product itself was saved.
- [ ] A link starting with `http://`, one with an IP address and one with `localhost` are refused on their row before anything is saved.
- [ ] Upload the same file again with the same links for the same product (as an update): no photo is doubled.
- [ ] A product that already has 10 photos: extra links are reported in the notification, nothing breaks.
- [ ] With Cloudinary credentials removed from the worker: the product is saved and a notification says photo import is not available.
- [ ] The fetched images appear in Cloudinary under `<root>/companies/<company id>/products/`.

### 3.6 Changing products you already have

- [ ] **Download my products (.xlsx)** opens in Excel and Google Sheets: the first column is `id`, the last is `status`, one row per product, the category written `Parent > Name`, specifications as `Label: Value; Label: Value`, `image_urls` empty.
- [ ] Change one price, one description and one brand; blank another product's brand cell. Upload. The review step says "N updates" and nothing else. Confirm: the three changes are on the products, the blanked brand is unchanged, and no product changed status (a live product is still live).
- [ ] Change the category of one product to another subcategory using `Parent > Name`: it moves and shows under the new category.
- [ ] Put a product id from **another seller** in a row: that row is refused ("not one of your products").
- [ ] Mix updates and new products in one file at the plan limit: updates are saved, new products over the limit are refused.
- [ ] Download as **CSV**, edit in Excel, save as CSV, upload: works, and non-English text survives.
- [ ] A seller with more than 1,000 products sees the notice that the file holds the first 1,000 (skip if you have no such account).
- [ ] Sign in as a **buyer** without a company and open `/seller/products/import`: you are not shown the page (you are sent to onboarding or sign-in).

## 4. Seller website editor and domains (Phase 4 fix)

The web proxy previously blocked these routes, so they have never worked in a browser. Test as Seller A. Details: [ADR-0018](../adr/0018-seller-site-editor.md), [ADR-0019](../adr/0019-custom-domains-and-tls.md), DNS setup in [deploy.md 5a](deploy.md).

- [ ] **Seller → My Website** loads with a live preview.
- [ ] Change the template, a colour and the hero text. **Save**: a success toast, and a reload keeps the change (this was a 404 before the fix).
- [ ] **Publish**: the site is live at `https://<subdomain>.<root-domain>`. It shows the seller's products, About and Contact pages, with correct colours and a "Powered by Digimart 360" footer link on a basic plan.
- [ ] Submit the site's enquiry form. An enquiry appears in the seller's inbox tagged **website**, and the seller gets an email in `/_mail/`.
- [ ] `https://<subdomain>.<root-domain>/sitemap.xml` and `/robots.txt` return the site's own files with canonical URLs.
- [ ] **Unpublish**: the site stops serving, and republishing restores it.
- [ ] **Custom domain** (needs a real domain you control, premium plan): enter it, add the CNAME and TXT records shown, press **Verify**. It moves to verified, a certificate is issued on the first visit, and the site loads on the custom domain. Remove the domain: it stops resolving to the site.
- [ ] A free-plan seller cannot add a custom domain and sees an upgrade message.
- [ ] The marketplace's own pages never appear on a seller host, and the seller site never shows marketplace navigation.

## 5. Language, currency and PWA (ADR-0023)

### 5.1 Language

- [ ] First visit with a browser set to Hindi starts in Hindi; with English, in English.
- [ ] The picker in the top strip (desktop) and the menu drawer (phone) switches language. The page changes without signing out, and the choice survives a reload and a new tab.
- [ ] Hindi text uses a proper Devanagari font (no empty boxes) and nothing is clipped or overlaps in the navbar, footer or bottom bar at 360, 768 and 1280 px.
- [ ] `<html lang>` is `hi-IN` in Hindi (View source).
- [ ] The home page section headings, footer, navbar, account menu, mobile bottom bar and offline page are in Hindi. Other pages stay in English (expected, see ADR-0023).
- [ ] **Have a Hindi reader review `apps/web/messages/hi.json`** and send corrections. Record who reviewed and when: ______________________.
- [ ] Seller sites are not affected by the language picker.

### 5.2 Currency

- [ ] Switch to **USD**: product cards show "≈ $…" and the product page keeps the rupee price with "≈ … (indicative)" beneath it. Small unit prices show cents.
- [ ] Switch to **INR**: the extra line and the "≈" disappear.
- [ ] Prices without a value still say "Ask for price" in every currency.
- [ ] Quotations, billing, invoices, the seller dashboard and seller sites stay in INR whatever the picker says.
- [ ] Structured data on a product page (View source, `application/ld+json`) still says `INR`.
- [ ] Decide who owns updating the reference rates (or set `FX_RATES`), and note it here: ______________________.

### 5.3 Install and offline

On an **Android phone in Chrome** and, if available, an iPhone in Safari:

- [ ] Chrome offers **Install app** (or Add to Home screen). After installing, the app opens full screen with the logo icon on the surface colour, not a screenshot or blank icon.
- [ ] The maskable icon is not cropped badly in the launcher.
- [ ] Long-press the icon: shortcuts for Post Requirement, Messages and Buy Leads appear.
- [ ] DevTools → Application → **Service Workers** shows `/sw.js` activated, and **Manifest** shows no errors.
- [ ] Turn the phone to airplane mode and open a page: the **offline page** appears (in the chosen language) with a working **Try again** button.
- [ ] Back online, pages load normally and show the signed-in user's own data.
- [ ] Sign out, then sign in as another user on the same phone: no data from the first user is shown anywhere (the worker caches no pages).
- [ ] Deploy a new web build: after a reload the new JavaScript runs (no stale assets).
- [ ] `curl -sI https://staging.yourdomain.com/sw.js | grep -i cache-control` shows `no-cache`.

## 6. New website pages

- [ ] **Exporters** button in the navbar and mobile drawer opens `/exporters`. Filtering by country (for example UAE) and by category narrows the list; the empty state offers "Post your requirement".
- [ ] **Sell** opens `/sell`. The plan preview shows the real plans and prices. The "Start selling free" button sends a signed-out visitor to login and then to onboarding, and a seller to their dashboard. `/sell#websites` scrolls to the websites section from the homepage banner.
- [ ] Footer **Careers** shows the notice. Create a page with the slug `careers` in **Admin → Pages**: it replaces the notice.
- [ ] `/<city>/<category>` such as `/ahmedabad/sarees` lists products from that city. `/atlantis/sarees` and `/ahmedabad/nonsense` both show the 404 page.
- [ ] `/sitemap.xml` lists `/exporters`, `/sell`, `/careers` and the city pages.

## 7. Regression checks

The release touched shared paths. Spot-check that nothing else broke:

- [ ] Sign in by email OTP, sign out, sign in again.
- [ ] Post a requirement as a buyer. A matching seller sees it as a buy lead and can unlock it (credits) and send a quotation. The buyer compares quotes.
- [ ] Buy a plan in Razorpay **test mode**. The invoice PDF downloads.
- [ ] Admin: approve the Jodhpur company, which makes its products searchable within two minutes; reject a product; edit a homepage banner (the homepage updates quickly).
- [ ] `https://api.staging.yourdomain.com/ready` reports database and Redis ok. `/api/docs` lists `POST /seller/products/import` and `POST /realtime/ticket`.

## 8. The API end-to-end tests

CI runs `pnpm test:e2e` against a PostgreSQL service container on every pull request, so a green PR check already covers these. To run them yourself against a real database (needs Docker locally):

```bash
docker compose up -d postgres redis
DATABASE_URL=postgresql://digimart:digimart@localhost:5432/digimart_test pnpm --filter @digimart/api db:deploy
pnpm --filter @digimart/api test:e2e
```

- [ ] The PR's **CI** run shows the e2e step green. Link: ______________________.
- [ ] If you ran them locally, all suites pass (auth, catalog, leads, seller, billing, admin, analytics, sites).

## 9. Load and limits (optional, recommended before production)

- [ ] Open 200 chat sockets (for example with `npx artillery quick --count 200 --num 1 ...` against a test account's ticket flow) and check API CPU and memory stay flat and `ulimit -n` for the API container is not close to its limit.
- [ ] Reindex while searching: `reindex.cli.js` should not make search slower than a second or show errors.
- [ ] Upload a 1,000-row file: it finishes in a few seconds per 200-row request, without the API timing out behind Caddy.

## 10. Sign-off

| Section                   | Result (pass / fail / skipped) | By  | Date |
| ------------------------- | ------------------------------ | --- | ---- |
| 1 Search                  |                                |     |      |
| 2 Live chat               |                                |     |      |
| 3 Bulk upload             |                                |     |      |
| 4 Seller websites         |                                |     |      |
| 5 Language, currency, PWA |                                |     |      |
| 6 New pages               |                                |     |      |
| 7 Regression              |                                |     |      |
| 8 E2E tests               |                                |     |      |

**Known gaps to carry forward** (not failures): Hindi has no separate URLs for search engines; exchange rates are a reference table; bulk upload cannot clear a field or delete products, and photo links must be direct image addresses; chat has no presence indicator and guest buyers get email only; the production Caddy must drop the staging `noindex` header; seller-site page views are not counted.

If a section fails, the quickest rollbacks are: remove `MEILI_MASTER_KEY` and redeploy (search back to PostgreSQL), or roll back the release as described in [deploy.md section 3](deploy.md).
