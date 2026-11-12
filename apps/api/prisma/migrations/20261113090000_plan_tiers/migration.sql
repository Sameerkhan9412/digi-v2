-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "planName" TEXT,
ADD COLUMN     "planTier" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "tier" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CreditTransaction" ADD COLUMN     "instalment" INTEGER;

-- CreateIndex
CREATE INDEX "Company_planTier_idx" ON "Company"("planTier");

-- CreateIndex
CREATE UNIQUE INDEX "CreditTransaction_subscriptionId_instalment_key" ON "CreditTransaction"("subscriptionId", "instalment");


-- Existing plans get their tier by code (seeded defaults); admins can change it later.
UPDATE "Plan" SET "tier" = CASE "code" WHEN 'silver' THEN 1 WHEN 'gold' THEN 2 WHEN 'platinum' THEN 3 ELSE 0 END;
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_tier_range" CHECK ("tier" BETWEEN 0 AND 3);
ALTER TABLE "Company" ADD CONSTRAINT "Company_planTier_range" CHECK ("planTier" BETWEEN 0 AND 3);

-- Companies on a running paid term get its tier now.
UPDATE "Company" c SET "planTier" = p."tier", "planName" = CASE WHEN p."tier" > 0 THEN p."name" END
FROM "Subscription" s JOIN "Plan" p ON p.id = s."planId"
WHERE s."companyId" = c.id AND s.status IN ('ACTIVE', 'SCHEDULED') AND s."startsAt" <= now() AND s."endsAt" > now();

-- Plan grants issued before monthly instalments covered the whole term up front: instalment 0
-- tells the monthly job that nothing more is due for that term.
UPDATE "CreditTransaction" SET "instalment" = 0 WHERE "reason" = 'PLAN_GRANT' AND "subscriptionId" IS NOT NULL;
