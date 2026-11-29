-- Rollback for 20261201090000_telecrm. Prisma does not run this file: apply it by hand
-- (psql -f rollback.sql) and then delete the row for this migration from "_prisma_migrations".
-- It only removes the CRM tables and types; no marketplace table is touched.
DROP TABLE IF EXISTS "CrmActivity", "CrmScoreEntry", "CrmLeadTag", "CrmFollowUp", "CrmLead",
  "CrmStaff", "CrmScoringRule", "CrmEvent", "CrmSetting" CASCADE;
DROP TYPE IF EXISTS "CrmStaffRole", "CrmTemperature", "CrmLeadStatus", "CrmLeadSource",
  "CrmEventStatus", "CrmFollowUpKind", "CrmFollowUpStatus";
