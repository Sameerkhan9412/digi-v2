# ADR-0008: Search and pagination

- **Status:** Accepted
- **Date:** 2026-11-09
- **Hat:** System architect + Software engineer

## Context

Phase 1 search must run on PostgreSQL (full-text + trigram) behind a `SearchService` interface, so that Phase 5 can switch to Meilisearch without changing callers. Lists must be paginated for infinite scroll on Android, while the web needs crawlable, numbered pages with a result count.

## Decision

### Search read model

- `SearchModule` (global) exposes the abstract `SearchService`, implemented by `PostgresSearchService`, plus `CardsService`. Catalog, companies, leads and CMS list through it instead of reading each other's tables. It is the one module that reads across tables by design, because it is a read model that Meilisearch will later replace.
- **Full-text:** a weighted `searchVector tsvector` column on `Product` (name A, brand B, description C), `Company` (name A, city/state B, about C) and `Requirement` (title A, description C). It is maintained by `BEFORE INSERT/UPDATE` triggers from migration `20261109120000_search` and indexed with GIN. Queries use `websearch_to_tsquery('english', q)`, which supports quoted phrases, `OR` and `-exclusions` with English stemming.
- **Typos:** `pg_trgm` word similarity (`q <% name`). It matches the best-matching span of a word, so "basmatti" finds "1121 Steam Basmati Rice" (plain `similarity()` would score the whole name and miss). The name columns have GIN trigram indexes, which also serve autocomplete (`ILIKE '%q%'`).
- **Ranking:** `ts_rank_cd + word_similarity`, then premium sellers, then views. With no query, featured and premium items come first, then the newest.
- **Shape of a query:** filters are SQL predicates with bound parameters, and `LIKE` wildcards in user input are escaped. The query returns a page of ids with `count(*) OVER()` (one round trip), and `CardsService` hydrates the ids into cards with field-limited `select`s.
- **Facets** (category, city, business type) are computed for `GET /search` only, for the filter sidebar.
- Only `ACTIVE` products of `APPROVED` companies and `OPEN` buy leads are ever public. Buy-lead cards never include contact fields, and seller contacts are masked (`+91 98XXX XXX10`, `s****@domain`).

### Pagination

- Every list accepts **either** `?cursor=` (opaque, from `meta.nextCursor`, for infinite scroll) **or** `?page=` (1-based, for numbered web pages). `limit` is at most 50.
- `meta = { limit, total, page, pageCount, nextCursor }`.
- The cursor encodes an offset. Keyset cursors would be more stable under concurrent inserts, but they don't work with relevance ranking. At marketplace scale, the occasional duplicate or skipped card while new listings arrive is acceptable.
- **Deep pagination is capped** at offset 2000: past that, users should refine the search rather than page further. Tampered cursors return `400 INVALID_CURSOR`.

### Web

- Search, category and company pages are server-rendered with real `<a>` pagination links and GET filter forms, so they work without JavaScript and can be shared.
- Filtered and deep category pages and all `/search` pages are `noindex, follow` and point their canonical at the clean listing.

### View counting

`POST /products/:id/views` is called by a browser beacon and deduplicated per visitor for 30 minutes in Redis. Counting during server-side rendering would see the web server's IP and break under caching.

## Consequences

- Swapping to Meilisearch (Phase 5) means implementing `SearchService`. Search-specific code lives only in `apps/api/src/search`.
- The triggers live in SQL migrations. Changing which columns are searchable needs a new migration that updates the function and backfills.
- Unit tests cover the composed SQL fragments and bound parameters. `test/catalog.e2e-spec.ts` verifies ranking, stemming, typo tolerance, facets and visibility rules against a real PostgreSQL in CI.
