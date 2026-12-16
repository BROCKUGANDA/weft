-- 0005_audit_platform_events.sql
-- Platform-level audit events (e.g. auth.session_created) carry
-- organization_id = '*' by design — they have no tenant organization.
-- The 0001 foreign key to organizations(id) rejects them on Postgres
-- (in-memory/dev stores never enforced it). Audit records are
-- append-only evidence; tenant scoping is enforced by RLS + the
-- repository's organization filter, not by referential integrity here.
ALTER TABLE audit_events
  DROP CONSTRAINT IF EXISTS audit_events_organization_id_fkey;
