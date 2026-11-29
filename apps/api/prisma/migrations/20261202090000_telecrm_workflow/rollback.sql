-- Rollback for 20261202090000_telecrm_workflow (apply by hand with psql, then delete this
-- migration's row from "_prisma_migrations"). Only CRM objects are removed.
DROP TABLE IF EXISTS "CrmCallLog", "CrmNote", "CrmStatusHistory", "CrmAssignment", "CrmAuditLog" CASCADE;
DROP TYPE IF EXISTS "CrmCallOutcome";
