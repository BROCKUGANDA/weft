-- Tenant isolation and append-only guarantees.
--
-- The API also filters by organization_id in every repository query. RLS is
-- the second, independent line of defence: even a forgetting query cannot
-- cross a tenant boundary when app.organization_id is set per request.

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'memberships','roles','workspaces','missions','mission_versions',
        'agents','agent_versions','agent_capabilities','connector_instances',
        'connector_credentials_metadata','workflow_definitions','workflow_versions',
        'workflow_nodes','workflow_edges','workflow_policies','workflow_runs',
        'workflow_events','agent_runs','tool_runs','payload_references',
        'trace_records','evaluation_suites','evaluation_cases','evaluation_runs',
        'evaluation_results','memory_records','context_sources','context_documents',
        'context_chunks','approvals','audit_events','collaboration_sessions',
        'comments','annotations','sync_conflicts','usage_records','notifications',
        'organization_policies'
      )
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'DROP POLICY IF EXISTS weft_tenant_isolation ON %I', t
    );
    EXECUTE format(
      'CREATE POLICY weft_tenant_isolation ON %I USING (organization_id = current_setting(''app.organization_id'', true)) WITH CHECK (organization_id = current_setting(''app.organization_id'', true))',
      t
    );
  END LOOP;
END $$;

-- Audit events and workflow events are immutable records.
CREATE OR REPLACE FUNCTION weft_reject_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'WEFT immutable record: % on % is not permitted', TG_OP, TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS audit_events_immutable ON audit_events;
CREATE TRIGGER audit_events_immutable
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION weft_reject_mutation();

DROP TRIGGER IF EXISTS workflow_events_immutable ON workflow_events;
CREATE TRIGGER workflow_events_immutable
  BEFORE UPDATE OR DELETE ON workflow_events
  FOR EACH ROW EXECUTE FUNCTION weft_reject_mutation();

-- Approval decisions are recorded in the approval row's JSONB array, never
-- by overwriting a previous decision; the row itself stays updateable for
-- state transitions but the operation fingerprint is guarded.
CREATE OR REPLACE FUNCTION weft_guard_approval_fingerprint() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.operation->>'fingerprint' IS DISTINCT FROM OLD.operation->>'fingerprint' THEN
    RAISE EXCEPTION 'WEFT-POLICY-001: approval operation fingerprint changed after creation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS approvals_fingerprint_guard ON approvals;
CREATE TRIGGER approvals_fingerprint_guard
  BEFORE UPDATE ON approvals
  FOR EACH ROW EXECUTE FUNCTION weft_guard_approval_fingerprint();
