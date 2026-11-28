#!/usr/bin/env node
/**
 * Create a development organization, workspace and 12 role-based agents
 * through the authoritative /api/v1 endpoints (no direct DB writes).
 *
 *   WEFT_API_URL=http://localhost:4000/api/v1 node scripts/seed-dev.mjs
 *
 * Uses WEFT_DEV_TOKEN if set; otherwise it relies on the API's development
 * auth bypass. No credentials are embedded in this file.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.WEFT_API_URL || 'http://localhost:4000/api/v1';
const TOKEN = process.env.WEFT_DEV_TOKEN || '';
const ORG_NAME = process.env.WEFT_DEV_ORG || 'WEFT Development';
const WORKSPACE_NAME = process.env.WEFT_DEV_WORKSPACE || 'Sandbox';

// Canonical role names from packages/shared-types/src/ids.ts.
const ROLES = [
  ['research', 'Research Agent'],
  ['analysis', 'Analysis Agent'],
  ['verification', 'Verification Agent'],
  ['extraction', 'Extraction Agent'],
  ['planning', 'Planning Agent'],
  ['monitoring', 'Monitoring Agent'],
  ['security_investigation', 'Security Agent'],
  ['code_review', 'Code Review Agent'],
  ['knowledge', 'Knowledge Agent'],
  ['reporting', 'Reporting Agent'],
  ['routing', 'Routing Agent'],
  ['custom', 'Custom Agent'],
];

async function request(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text.slice(0, 300) };
  }
  if (!response.ok) {
    throw new Error(`${method} ${path} -> ${response.status}: ${JSON.stringify(payload)}`);
  }
  return payload.data ?? payload;
}

try {
  const health = await request('GET', '/platform/health');
  console.log(`API reachable: ${JSON.stringify(health.status ?? health).slice(0, 120)}`);
} catch (error) {
  console.error(`ERROR: cannot reach ${API}: ${error.message}`);
  console.error('Start the stack first: make compose-up PROFILE=core');
  process.exit(1);
}

let organizations = [];
try {
  organizations = await request('GET', '/organizations');
} catch {
  organizations = [];
}
let org = organizations.find((o) => o.name === ORG_NAME);
if (!org) org = await request('POST', '/organizations', { name: ORG_NAME, slug: 'weft-dev' });
console.log(`Organization: ${org.id}`);

const workspaces = await request('GET', '/workspaces').catch(() => []);
let workspace = workspaces.find((w) => w.name === WORKSPACE_NAME && w.organizationId === org.id);
if (!workspace) {
  workspace = await request('POST', '/workspaces', {
    organizationId: org.id,
    name: WORKSPACE_NAME,
    slug: 'sandbox',
  });
}
console.log(`Workspace: ${workspace.id}`);

const existing = await request('GET', '/agents').catch(() => []);
let created = 0;
for (const [role, title] of ROLES) {
  if (existing.some((a) => a.role === role && a.workspaceId === workspace.id)) continue;
  await request('POST', '/agents', {
    organizationId: org.id,
    workspaceId: workspace.id,
    name: title,
    role,
    roleTitle: title,
    description: `Development template for the ${role} role.`,
  });
  created += 1;
}
console.log(`Seed complete: ${created} agent(s) created, ${ROLES.length - created} already present.`);

// Keep this file honest about provenance: the seed content is duplicated from
// infrastructure/database/seed.sql, so reading both cannot diverge silently.
const sql = await readFile(join(ROOT, 'infrastructure', 'database', 'seed.sql'), 'utf8');
for (const [role] of ROLES) {
  if (!sql.includes(`'${role}'`)) {
    console.error(`ERROR: seed.sql is missing canonical role '${role}'`);
    process.exit(1);
  }
}
console.log('SQL seed and API seed agree on the 12 canonical roles.');
