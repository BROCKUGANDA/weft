-- Hardening migration (2026-12-15): make the Postgres TenantStore match its
-- schema map. The store's `toParams` serializes every non-scalar field into a
-- `data` JSONB column, but most 0001 tables never had one, so Postgres writes
-- failed. This migration adds that column everywhere the schema map needs it,
-- creates the tables the store uses but 0001 never defined, and adds the
-- missing scalar columns the schema map already assumes.
--
-- Sequence accept/reject rule: `PostgresStore.nextSequence` stays MAX(seq)+1,
-- but the unique index `uq_workflow_events_org_run_seq` below makes concurrent
-- duplicate sequences fail loudly (surfaced as WEFT-SYNC-001 by the runs
-- adapter) instead of silently corrupting the event order. 0001 already has
-- UNIQUE(run_id, seq); this index scopes the same guarantee per tenant.
--
-- Idempotent: every statement uses IF NOT EXISTS / DROP POLICY IF EXISTS, so
-- re-running applies nothing twice.

-- 1. `data` JSONB column on every schema-map table except the globals
--    (users, organizations, tool_definitions keep their 0001 shape; the
--    store still writes only scalar columns for them via toParams because
--    their records carry no non-scalar payload beyond `settings`, which is
--    a real 0001 column on organizations).
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'memberships','roles','permissions','workspaces','missions',
        'mission_versions','agents','agent_versions','agent_capabilities',
        'tool_versions','connector_instances','connector_credentials_metadata',
        'workflow_definitions','workflow_versions','workflow_nodes',
        'workflow_edges','workflow_policies','organization_policies',
        'workflow_runs','workflow_events','agent_runs','tool_runs',
        'trace_records','payload_references','evaluation_suites',
        'evaluation_cases','evaluation_runs','evaluation_results',
        'memory_records','context_sources','context_documents',
        'approvals','audit_events','collaboration_sessions','comments',
        'annotations','sync_conflicts','usage_records','notifications',
        'organization_settings'
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %I ADD COLUMN IF NOT EXISTS data JSONB NOT NULL DEFAULT ''{}''::jsonb', t
    );
  END LOOP;
END $$;

-- 2. Tables the store uses but 0001 never defined (minimal shapes; nested
--    domain payloads live in `data`, hot fields stay scalar columns).
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  ip TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  route TEXT,
  key TEXT,
  response_status INTEGER,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mission_plans (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  mission_id TEXT,
  workspace_id TEXT,
  stage TEXT,
  stage_index INTEGER,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mission_templates (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  name TEXT,
  category TEXT,
  version INTEGER,
  published BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workflow_checkpoints (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- context_chunks is in the schema map (scalar source_id/document_id/
-- chunk_index) but was never created by 0001; create its minimal shape so
-- the store's data-column rule above is uniform.
CREATE TABLE IF NOT EXISTS context_chunks (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  source_id TEXT,
  document_id TEXT,
  chunk_index INTEGER,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Missing scalar columns the schema map already assumes.
ALTER TABLE users ADD COLUMN IF NOT EXISTS external_subject TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS emergency_stop_active BOOLEAN NOT NULL DEFAULT false;

-- 4. Full event payload column for durable replay (the realtime gateway's
--    Postgres event store reads payloads from here).
ALTER TABLE workflow_events ADD COLUMN IF NOT EXISTS payload JSONB;

-- 5. RLS + tenant policy on the newly created tenant tables (same policy
--    shape as 0003; sessions/idempotency_keys carry a nullable
--    organization_id because global/session records may have none, in which
--    case the policy simply never matches a tenant scope).
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'sessions','idempotency_keys','mission_plans','mission_templates',
        'workflow_checkpoints','context_chunks'
      )
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS weft_tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY weft_tenant_isolation ON %I USING (organization_id = current_setting(''app.organization_id'', true)) WITH CHECK (organization_id = current_setting(''app.organization_id'', true))',
      t
    );
  END LOOP;
END $$;

-- 6. Per-tenant monotonic-sequence uniqueness (see header accept/reject rule).
CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_events_org_run_seq
  ON workflow_events(organization_id, run_id, seq);

CREATE INDEX IF NOT EXISTS idx_sessions_org ON sessions(organization_id);
CREATE INDEX IF NOT EXISTS idx_workflow_checkpoints_run ON workflow_checkpoints(organization_id, run_id);
