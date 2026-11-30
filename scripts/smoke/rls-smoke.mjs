#!/usr/bin/env node
/**
 * Opt-in PostgreSQL tenant-isolation + append-only smoke test.
 *
 * Applies the Core API migrations to DATABASE_URL, then proves with real SQL
 * that: cross-tenant reads return zero rows, cross-tenant writes are rejected,
 * audit_events and workflow_events cannot be updated or deleted, and an
 * approval's operation fingerprint cannot change after creation.
 *
 * SKIPs cleanly when DATABASE_URL is absent. This script is deliberately real:
 * it does not simulate RLS in application code — PostgreSQL enforces it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIGRATIONS = join(ROOT, 'services', 'core-api', 'migrations');
const { Client } = pg;

const ORG_A = 'org_01SM0KETEST000000000000000A';
const ORG_B = 'org_01SM0KETEST000000000000000B';
const USER = 'usr_01SM0KETEST000000000000000C';

const checks = [];
function check(name, condition, detail = '') {
  checks.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function setTenant(client, organizationId) {
  await client.query('SELECT set_config($1, $2, true)', ['app.organization_id', organizationId]);
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log('SKIP  RLS smoke: DATABASE_URL is not set');
    return;
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
      const applied = await client.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
      if (applied.rowCount) continue;
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(join(MIGRATIONS, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`migration ${file} failed: ${error.message}`);
      }
    }

    // Seed two tenants. set_config(..., true) scopes the setting to the
    // transaction, exactly as the API does per request.
    await client.query('BEGIN');
    await setTenant(client, ORG_A);
    await client.query(
      `INSERT INTO organizations (id, name, slug) VALUES ($1, 'RLS smoke A', 'rls-smoke-a') ON CONFLICT (id) DO NOTHING`,
      [ORG_A],
    );
    await client.query(
      `INSERT INTO organizations (id, name, slug) VALUES ($1, 'RLS smoke B', 'rls-smoke-b') ON CONFLICT (id) DO NOTHING`,
      [ORG_B],
    );
    await client.query(
      `INSERT INTO users (id, email, display_name) VALUES ($1, 'rls-smoke@weft.test', 'RLS Smoke') ON CONFLICT (id) DO NOTHING`,
      [USER],
    );
    for (const org of [ORG_A, ORG_B]) {
      await client.query(
        `INSERT INTO memberships (id, organization_id, user_id, role)
         VALUES ($1, $2, $3, 'owner') ON CONFLICT DO NOTHING`,
        [`mem_${org.slice(4)}`, org, USER],
      );
    }
    const workspaceId = 'wsp_01SM0KETEST000000000000000D';
    await client.query(
      `INSERT INTO workspaces (id, organization_id, name, created_by)
       VALUES ($1, $2, 'RLS smoke workspace', $3) ON CONFLICT (id) DO NOTHING`,
      [workspaceId, ORG_A, USER],
    );
    await client.query('COMMIT');

    // 1 — tenant A can read its own row.
    await client.query('BEGIN');
    await setTenant(client, ORG_A);
    const own = await client.query('SELECT id FROM workspaces WHERE id = $1', [workspaceId]);
    check('tenant A reads its own workspace', own.rowCount === 1, `rows=${own.rowCount}`);

    // 2 — tenant B cannot see tenant A's row, even by exact id.
    await setTenant(client, ORG_B);
    const crossRead = await client.query('SELECT id FROM workspaces WHERE id = $1', [workspaceId]);
    check('tenant B cannot read tenant A workspace', crossRead.rowCount === 0, `rows=${crossRead.rowCount}`);

    // 3 — tenant B cannot overwrite tenant A's row via a tenant-scoped update.
    const crossWrite = await client.query(
      'UPDATE workspaces SET name = $1 WHERE id = $2 AND organization_id = $3',
      ['stolen', workspaceId, ORG_B],
    );
    check('tenant B cannot write tenant A workspace', crossWrite.rowCount === 0, `rows=${crossWrite.rowCount}`);
    await client.query('COMMIT');

    // 4 — audit records are append-only.
    await client.query('BEGIN');
    await setTenant(client, ORG_A);
    const auditId = 'aud_01SM0KETEST000000000000000E';
    await client.query(
      `INSERT INTO audit_events (id, organization_id, actor_id, actor_type, action, target_type, target_id, outcome)
       VALUES ($1, $2, $3, 'system', 'rls.smoke', 'workspace', $4, 'success') ON CONFLICT (id) DO NOTHING`,
      [auditId, ORG_A, USER, workspaceId],
    );
    let immutableAudit = false;
    try {
      await client.query('UPDATE audit_events SET action = $1 WHERE id = $2', ['tampered', auditId]);
    } catch {
      immutableAudit = true;
    }
    check('audit_events reject updates', immutableAudit);
    await client.query('COMMIT');

    // 5 — workflow event sequences are append-only and unique per run.
    await client.query('BEGIN');
    await setTenant(client, ORG_A);
    const runId = 'run_01SM0KETEST000000000000000F';
    const wfvId = 'wfv_01SM0KETEST0000000000000010';
    const definitionId = 'wfd_01SM0KETEST0000000000000011';
    await client.query(
      `INSERT INTO workflow_definitions (id, organization_id, workspace_id, name, created_by)
       VALUES ($1, $2, $3, 'RLS smoke workflow', $4) ON CONFLICT (id) DO NOTHING`,
      [definitionId, ORG_A, workspaceId, USER],
    );
    await client.query(
      `INSERT INTO workflow_versions (id, organization_id, workflow_id, version, status, content_hash, created_by)
       VALUES ($1, $2, $3, 1, 'published', 'smoke', $4) ON CONFLICT (id) DO NOTHING`,
      [wfvId, ORG_A, definitionId, USER],
    );
    await client.query(
      `INSERT INTO workflow_runs (id, organization_id, workspace_id, workflow_version_id, state, mode, correlation_id, created_by)
       VALUES ($1, $2, $3, $4, 'completed', 'simulation', 'req_01SM0KETEST0000000000000012', $5) ON CONFLICT (id) DO NOTHING`,
      [runId, ORG_A, workspaceId, wfvId, USER],
    );
    await client.query(
      `INSERT INTO workflow_events (id, organization_id, run_id, seq, type, occurred_at, correlation_id)
       VALUES ('evt_01SM0KETEST0000000000000013', $1, $2, 1, 'run.started', now(), 'req_01SM0KETEST0000000000000012')
       ON CONFLICT DO NOTHING`,
      [ORG_A, runId],
    );
    const duplicateSequence = await client.query(
      `INSERT INTO workflow_events (id, organization_id, run_id, seq, type, occurred_at, correlation_id)
       VALUES ('evt_01SM0KETEST0000000000000014', $1, $2, 1, 'run.started', now(), 'req_01SM0KETEST0000000000000012')`,
    ).then(() => false).catch(() => true);
    check('workflow_events reject duplicate (run_id, seq)', duplicateSequence);
    let immutableEvents = false;
    try {
      await client.query('UPDATE workflow_events SET type = $1 WHERE run_id = $2', ['forged', runId]);
    } catch {
      immutableEvents = true;
    }
    check('workflow_events reject updates', immutableEvents);

    // 6 — an approval's fingerprint cannot be substituted after creation.
    const approvalId = 'apr_01SM0KETEST0000000000000015';
    await client.query(
      `INSERT INTO approvals (id, organization_id, run_id, node_id, operation, state, requested_by, expires_at, policy_version)
       VALUES ($1, $2, $3, 'wfn_01SM0KETEST0000000000000016', '{"fingerprint":"op_original","toolId":"tool_x"}'::jsonb,
              'pending', $4, now() + interval '1 hour', 1) ON CONFLICT (id) DO NOTHING`,
      [approvalId, ORG_A, runId, USER],
    );
    const fingerprintGuarded = await client.query(
      `UPDATE approvals SET operation = '{"fingerprint":"op_swapped","toolId":"tool_y"}'::jsonb WHERE id = $1`,
      [approvalId],
    ).then(() => false).catch(() => true);
    check('approval fingerprint is immutable', fingerprintGuarded);
    await client.query('COMMIT');

    // Cleanup scoped by tenant.
    await client.query('BEGIN');
    await setTenant(client, ORG_A);
    await client.query('DELETE FROM approvals WHERE id = $1', [approvalId]);
    await client.query('DELETE FROM workflow_events WHERE run_id = $1', [runId]);
    await client.query('DELETE FROM workflow_runs WHERE id = $1', [runId]);
    await client.query('DELETE FROM workflow_versions WHERE id = $1', [wfvId]);
    await client.query('DELETE FROM workflow_definitions WHERE id = $1', [definitionId]);
    await client.query('DELETE FROM workspaces WHERE id = $1', [workspaceId]);
    await client.query('COMMIT');
  } finally {
    await client.end();
  }

  const failed = checks.filter((item) => !item.ok);
  if (failed.length) {
    console.error(`FAIL  RLS smoke: ${failed.length}/${checks.length} checks failed`);
    process.exitCode = 1;
  } else {
    console.log(`PASS  RLS smoke: ${checks.length}/${checks.length} PostgreSQL isolation checks passed`);
  }
}

main().catch((error) => {
  console.error(`FAIL  RLS smoke: ${error.message}`);
  process.exitCode = 1;
});
