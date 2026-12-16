-- 0006_global_table_columns.sql
-- Global tables (no `data` JSONB column) whose domain records carry fields
-- the store persists as scalar columns, but which 0001 never created:
--   tool_definitions.workspace_id / connector_id (record scoping fields)
--   workflow_definitions.current_version_id (set on publish, mirrors agents)
-- All nullable: existing rows keep NULL and read back via record defaults.
ALTER TABLE tool_definitions ADD COLUMN IF NOT EXISTS workspace_id TEXT;
ALTER TABLE tool_definitions ADD COLUMN IF NOT EXISTS connector_id TEXT;
ALTER TABLE workflow_definitions ADD COLUMN IF NOT EXISTS current_version_id TEXT;
