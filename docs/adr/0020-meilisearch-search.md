# ADR-0020: Meilisearch for search, with PostgreSQL as the fallback

- **Status:** Accepted
- **Date:** 2026-11-16
- **Hat:** System architect + Software engineer + DevOps engineer

## Context

[ADR-0008](0008-search-and-pagination.md) put search behind a `SearchService` interface and used PostgreSQL full-text search with trigram matching. Phase 5 asks for search that handles typos well and understands Hindi queries. PostgreSQL's English-only text search cannot do the second at all, and its typo handling is limited to name fields.

## Decision

### Meilisearch behind the same interface

`MeilisearchService` implements `SearchService`. Controllers, filters, sort options and response shapes do not change.

- **Meilisearch finds ids; PostgreSQL still builds the cards.** `CardsService` loads each hit from the database. A document that is a minute stale can affect ranking but never what the page shows (price, name, badges).
- **Four indexes:** `products`, `companies`, `buy_leads` and `categories` (categories only feed autocomplete).
- **Only public rows are indexed.** A product needs `ACTIVE` status and an `APPROVED` seller; a buy lead needs `OPEN`. This is the same rule the Postgres search applies in SQL.
- **No client library.** Meilisearch speaks JSON over HTTP, so `packages/shared/server/meili.ts` is a small wrapper on `fetch`. It is injectable, which keeps it unit-testable.

### PostgreSQL stays as the fallback

Search is an optimisation, not a dependency of the marketplace.

- Without `MEILI_HOST` the API uses PostgreSQL, exactly as in Phase 1.
- With it, a failed Meilisearch call is answered by PostgreSQL in the same request. The API then skips Meilisearch for 30 seconds so a dead engine does not add a timeout to every page.
- The homepage's featured products (a daily rotation capped per seller) stay in SQL, where that logic is simpler and exact.

### How the index stays in step

The worker copies changed rows; nothing in the API has to emit events.

- **Incremental sync every minute.** Rows are read in `(updatedAt, id)` order from a position saved in Redis. A row that stopped being public is deleted from the index.
- **Changes ripple.** A seller change refreshes their products (name, city, plan tier and approval are copied into product documents). A category change refreshes its products and buy leads. A product change refreshes its seller's category list.
- **Nightly reconcile.** It compares ids in both directions, which catches hard deletes that an `updatedAt` scan cannot see, and anything a missed run left behind.
- **Reindex on demand.** `pnpm --filter @digimart/worker search:reindex` queues a full rebuild.
- **Index settings are code.** The worker applies them on start, so changing a ranking rule is a deploy.

### Ranking

- **Text relevance first, plan tier as the tie-breaker.** [ADR-0015](0015-plan-visibility-monthly-credits.md) multiplies relevance by 1.3 or 1.5 for Gold and Platinum sellers. Meilisearch cannot multiply scores, so the plan tier is the last ranking rule: among equally good matches, higher plans come first. This is a weaker boost than before; it never lets a worse match beat a better one, but it also does not lift a Gold seller's slightly worse match above a Free seller's slightly better one.
- **Explicit sorts win.** `sort` is the first rule, so "Newest" or "Price: low to high" is a real sort rather than a hint.
- **Browsing without a query** orders featured, then higher plan, then newest.

### Typos and Hindi

- **Typos:** one typo allowed from 4 letters, two from 8. Prefix matching on the last word gives autocomplete.
- **Hindi:** listings are written in English, so Hindi queries are bridged with synonym groups that mix Devanagari, common Hinglish spellings and the English term (for example साड़ी, sari, saree). About 40 groups cover the seeded categories and common trade words. Meilisearch tokenises Devanagari natively, so Hindi text in listings is searchable as it is.

### Security and configuration

- The API only reads. Give it a search-only key; the worker needs the admin key.
- `MEILI_HOST` and `MEILI_API_KEY` are set on both. Leaving `MEILI_HOST` unset turns the whole feature off.
- Filter values are JSON-quoted before they reach Meilisearch, so user input cannot add filter clauses (covered by a test).

## Consequences

- **Freshness.** Search results can lag the database by about a minute. Content never lags, because cards come from PostgreSQL.
- **Refresh cost.** A seller update (for example the daily response-rate recompute) re-sends that seller's products. This is cheap at current volumes; if it grows, keep a hash per document and send only changes.
- **Synonyms are maintained by hand.** Adding a Hindi term is a code change. A later step could move the list into the admin panel.
- **Hindi coverage is a bridge, not translation.** Product pages stay English until listing translation exists (Phase 5d covers the interface only).
- **Cost.** Meilisearch needs memory in proportion to the index. The staging container is small; size it before production.
- **Not verified here.** The unit tests use fakes. Run a real Meilisearch (`docker compose --profile search up -d`), start the worker, and check a search before relying on it. Ranking behaviour in particular needs a look with real data.
- **Operational.** On staging, set `COMPOSE_PROFILES=search` and `MEILI_MASTER_KEY` to turn it on, and create a search-only key for the API (see the deploy runbook).
