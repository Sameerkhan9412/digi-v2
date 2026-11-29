-- CreateEnum
CREATE TYPE "CrmCallOutcome" AS ENUM ('CONNECTED', 'INTERESTED', 'NOT_INTERESTED', 'NO_ANSWER', 'BUSY', 'SWITCHED_OFF', 'WRONG_NUMBER', 'CALLBACK_REQUESTED', 'FOLLOW_UP_REQUIRED', 'PAYMENT_PENDING', 'CONVERTED', 'DO_NOT_CONTACT');

-- CreateTable
CREATE TABLE "CrmCallLog" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "callerId" TEXT,
    "outcome" "CrmCallOutcome" NOT NULL,
    "calledAt" TIMESTAMP(3) NOT NULL,
    "durationSeconds" INTEGER,
    "customerResponse" TEXT,
    "interest" TEXT,
    "requirements" TEXT,
    "notes" TEXT,
    "nextFollowUpAt" TIMESTAMP(3),
    "provider" TEXT,
    "providerCallId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmCallLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmNote" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmStatusHistory" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "fromStatus" "CrmLeadStatus",
    "toStatus" "CrmLeadStatus" NOT NULL,
    "actorId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAssignment" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "fromUserId" TEXT,
    "toUserId" TEXT,
    "actorId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CrmCallLog_leadId_calledAt_idx" ON "CrmCallLog"("leadId", "calledAt");

-- CreateIndex
CREATE INDEX "CrmCallLog_callerId_calledAt_idx" ON "CrmCallLog"("callerId", "calledAt");

-- CreateIndex
CREATE INDEX "CrmCallLog_outcome_calledAt_idx" ON "CrmCallLog"("outcome", "calledAt");

-- CreateIndex
CREATE INDEX "CrmNote_leadId_createdAt_idx" ON "CrmNote"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmStatusHistory_leadId_createdAt_idx" ON "CrmStatusHistory"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmAssignment_leadId_createdAt_idx" ON "CrmAssignment"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmAssignment_toUserId_createdAt_idx" ON "CrmAssignment"("toUserId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmAuditLog_createdAt_idx" ON "CrmAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "CrmAuditLog_entityType_entityId_idx" ON "CrmAuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "CrmAuditLog_actorId_idx" ON "CrmAuditLog"("actorId");

-- AddForeignKey
ALTER TABLE "CrmCallLog" ADD CONSTRAINT "CrmCallLog_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCallLog" ADD CONSTRAINT "CrmCallLog_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmNote" ADD CONSTRAINT "CrmNote_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmNote" ADD CONSTRAINT "CrmNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStatusHistory" ADD CONSTRAINT "CrmStatusHistory_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStatusHistory" ADD CONSTRAINT "CrmStatusHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAssignment" ADD CONSTRAINT "CrmAssignment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAssignment" ADD CONSTRAINT "CrmAssignment_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAssignment" ADD CONSTRAINT "CrmAssignment_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAssignment" ADD CONSTRAINT "CrmAssignment_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAuditLog" ADD CONSTRAINT "CrmAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

