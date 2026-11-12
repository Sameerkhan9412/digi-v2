-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "searchVector" tsvector;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "searchVector" tsvector;

-- AlterTable
ALTER TABLE "Requirement" ADD COLUMN     "searchVector" tsvector;

-- CreateIndex
CREATE INDEX "Category_name_trgm_idx" ON "Category" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Company_searchVector_idx" ON "Company" USING GIN ("searchVector");

-- CreateIndex
CREATE INDEX "Company_name_trgm_idx" ON "Company" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Product_searchVector_idx" ON "Product" USING GIN ("searchVector");

-- CreateIndex
CREATE INDEX "Product_name_trgm_idx" ON "Product" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Requirement_searchVector_idx" ON "Requirement" USING GIN ("searchVector");


-- ───────────────────────────────────────────────────────────────────────────
-- Full-text vectors maintained by triggers (hand-written; Prisma does not model
-- triggers, so `migrate dev` ignores them and reports no drift). ADR-0008.
-- 'english' config gives stemming ("machines" → "machin"); Hindi arrives with
-- Meilisearch in Phase 5.
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION product_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('english', coalesce(NEW."name", '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW."brand", '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW."description", '')), 'C');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER product_search_vector_trigger
  BEFORE INSERT OR UPDATE OF "name", "brand", "description" ON "Product"
  FOR EACH ROW EXECUTE FUNCTION product_search_vector_update();

CREATE OR REPLACE FUNCTION company_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('english', coalesce(NEW."name", '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW."city", '') || ' ' || coalesce(NEW."state", '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW."about", '')), 'C');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER company_search_vector_trigger
  BEFORE INSERT OR UPDATE OF "name", "city", "state", "about" ON "Company"
  FOR EACH ROW EXECUTE FUNCTION company_search_vector_update();

CREATE OR REPLACE FUNCTION requirement_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('english', coalesce(NEW."title", '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW."description", '')), 'C');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER requirement_search_vector_trigger
  BEFORE INSERT OR UPDATE OF "title", "description" ON "Requirement"
  FOR EACH ROW EXECUTE FUNCTION requirement_search_vector_update();

-- Backfill rows that existed before this migration.
UPDATE "Product" SET "name" = "name";
UPDATE "Company" SET "name" = "name";
UPDATE "Requirement" SET "title" = "title";
