/**
 * Mock API for Playwright: intercepts the versioned API path prefix and
 * fulfills from the same fixture vocabulary as src/demo. Every response
 * carries an X-Weft-Fixture demo header, which the console labels visibly.
 */
import type { Page } from '@playwright/test';
import type { OrganizationPolicy } from '@weft/shared-types';
import { DEMO_ULID, iso, NOW } from './fixture-data';

function id(prefix: string, n: number): string {
  return `${prefix}_${DEMO_ULID(n)}`;
}

const ORG = id('org', 1);
const WS = id('wsp', 10);

function envelope(data: unknown) {
  // Paginated payloads use the canonical top-level paged() shape
  // ({data, page, correlationId}); everything else uses the ApiSuccess
  // wrapper ({data, correlationId}).
  const isPaged =
    typeof data === 'object' && data !== null && 'page' in data && 'data' in data;
  return {
    status: 200,
    contentType: 'application/json',
    // Access-Control-Expose-Headers is required: the API base is
    // cross-origin to the page, so without it fetch() cannot read
    // X-Weft-Fixture and the shell never enters fixture mode.
    headers: {
      'X-Weft-Fixture': 'demo',
      'X-Correlation-Id': 'e2e_fixture',
      'Access-Control-Expose-Headers': 'X-Weft-Fixture, X-Correlation-Id',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(isPaged ? { ...(data as object), correlationId: 'e2e_fixture' } : { data, correlationId: 'e2e_fixture' }),
  };
}

function pageOf(data: unknown[]) {
  return { data, page: { limit: 50, total: data.length, hasMore: false } };
}

function session() {
  return {
    accessToken: 'e2e-access-token',
    refreshToken: 'e2e-refresh-token',
    tokenType: 'Bearer',
    expiresAt: new Date(NOW + 8 * 3_600_000).toISOString(),
    correlationId: 'e2e_fixture',
  };
}

export async function installMockApi(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();

    // ------------------------------------------------------------ auth
    if (path === '/auth/sessions' && method === 'POST') return route.fulfill(envelope(session()));
    if (path === '/auth/sessions/refresh' && method === 'POST') return route.fulfill(envelope(session()));
    if (path === '/auth/sessions/revoke') return route.fulfill(envelope(null));
    if (path === '/auth/me') {
      return route.fulfill(
        envelope({
          id: 'user_ada',
          displayName: 'Ada Byron',
          email: 'ada@azimara.example.com',
          memberships: [
            { organization: { id: ORG, name: 'Azimara Robotics', slug: 'azimara', settings: {}, createdAt: iso(5000) }, role: 'owner' },
          ],
        }),
      );
    }

    // ------------------------------------------------------- organizations
    if (path === '/organizations') {
      return route.fulfill(envelope(pageOf([{ id: ORG, name: 'Azimara Robotics', slug: 'azimara', settings: {}, createdAt: iso(5000) }])));
    }
    if (path.startsWith('/organizations/') && path.endsWith('/members')) {
      return route.fulfill(
        envelope(
          pageOf([
            { id: id('mem', 1), organizationId: ORG, userId: 'user_ada', role: 'owner', createdAt: iso(5000) },
            { id: id('mem', 2), organizationId: ORG, userId: 'user_grace', role: 'reviewer', createdAt: iso(4000) },
          ]),
        ),
      );
    }

    // ---------------------------------------------------------- workspaces
    if (path === '/workspaces' && method === 'GET') {
      return route.fulfill(
        envelope(
          pageOf([
            { id: WS, name: 'Incident Response', description: 'Signal triage and incident write-ups.', createdAt: iso(9000), createdBy: 'user_ada' },
            { id: id('wsp', 11), name: 'Supplier Digest', description: 'Weekly supplier intelligence.', createdAt: iso(8000), createdBy: 'user_grace' },
            { id: id('wsp', 12), name: 'Contract Review', description: 'Clause extraction over vendor contracts.', createdAt: iso(7000), createdBy: 'user_linus' },
          ]),
        ),
      );
    }
    if (path.startsWith('/workspaces/')) {
      return route.fulfill(
        envelope({ id: path.split('/')[2], name: 'Incident Response', description: 'Signal triage and incident write-ups.', createdAt: iso(9000), createdBy: 'user_ada' }),
      );
    }

    // --------------------------------------------------------------- agents
    if (path === '/agents' && method === 'GET') {
      return route.fulfill(
        envelope(
          pageOf([
            { id: id('agt', 30), organizationId: ORG, workspaceId: WS, name: 'Signal triage analyst', role: 'analysis', lifecycleState: 'published', currentVersionId: id('agv', 300), createdAt: iso(5000), updatedAt: iso(500), createdBy: 'user_ada', tags: ['incident'] },
            { id: id('agt', 31), organizationId: ORG, workspaceId: WS, name: 'Deep source researcher', role: 'research', lifecycleState: 'draft', currentVersionId: id('agv', 310), createdAt: iso(4000), updatedAt: iso(600), createdBy: 'user_ada', tags: [] },
          ]),
        ),
      );
    }
    if (path === '/agents/templates') return route.fulfill(envelope(pageOf([])));
    if (path.startsWith('/agents/') && path.endsWith('/versions')) {
      return route.fulfill(
        envelope(
          pageOf([
            {
              id: id('agv', 300),
              agentId: id('agt', 30),
              version: 2,
              status: 'published',
              config: {
                name: 'Signal triage analyst',
                description: 'Reads incident signals and drafts findings.',
                role: 'analysis',
                roleTitle: 'Signal triage analyst',
                systemInstructions: 'Triage incident signals and cite every claim.',
                model: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
                allowedToolIds: [],
                toolPolicy: { allowUnlistedTools: false, requireExplicitToolApproval: true, maxCallsPerRun: 50 },
                dataPermissions: [],
                contextPolicy: { sources: [], maxChunksPerRetrieval: 12, maxContextTokens: 32000, enforceAccessScope: true, requireCitations: true },
                memoryPolicy: { scopes: ['run'], writePolicy: 'on_success', maxRecords: 1000, requireValidationForPromotion: true },
                tokenLimits: { contextTokens: 128000, maxOutputTokens: 8192 },
                timeouts: { requestTimeoutMs: 120000, totalRunTimeoutMs: 600000, cancellationGraceMs: 15000 },
                retryPolicy: { maxAttempts: 3, initialDelayMs: 1000, backoffFactor: 2, maxDelayMs: 60000, retryOn: ['provider_timeout'] },
                costBudget: { maxCostUsd: 2, currency: 'USD', warnAtPercent: 80 },
                outputSchema: { format: 'json', schema: {}, requireSchemaValid: true },
              },
              configHash: 'c1a7f0',
              createdAt: iso(500),
              createdBy: 'user_ada',
              notes: 'e2e fixture version',
            },
          ]),
        ),
      );
    }
    if (path.startsWith('/agents/') && path.endsWith('/metrics')) {
      return route.fulfill(envelope({ runs: 10, successRate: 0.9, averageLatencyMs: 8000, averageCostUsd: 0.3, retryRate: 0.05, tokenUsage: { prompt: 1000, completion: 500, total: 1500 } }));
    }
    if (path.startsWith('/agents/') && method === 'GET') {
      return route.fulfill(
        envelope({
          id: id('agt', 30),
          organizationId: ORG,
          workspaceId: WS,
          name: 'Signal triage analyst',
          role: 'analysis',
          lifecycleState: 'published',
          currentVersionId: id('agv', 300),
          createdAt: iso(5000),
          updatedAt: iso(500),
          createdBy: 'user_ada',
          tags: ['incident'],
        }),
      );
    }
    if (path.startsWith('/agents/') && path.endsWith('/validate')) {
      return route.fulfill(envelope({ workflowVersionId: 'n/a', valid: true, errors: 0, warnings: 0, issues: [], checkedAt: new Date().toISOString() }));
    }
    if (path.startsWith('/agents/') && path.endsWith('/publish')) {
      return route.fulfill(envelope({ id: id('agv', 301), agentId: id('agt', 30), version: 3, status: 'published', config: {}, configHash: 'aa11', createdAt: iso(1), createdBy: 'user_ada' }));
    }

    // ------------------------------------------------------------ workflows
    if (path === '/workflows' && method === 'GET') {
      return route.fulfill(
        envelope(
          pageOf([
            {
              id: id('wfd', 40),
              workspaceId: WS,
              name: 'Incident triage pipeline',
              description: 'Signal → research → verification → report.',
              latestVersionId: id('wfv', 400),
              version: 4,
              status: 'published',
              updatedAt: iso(500),
              createdBy: 'user_ada',
            },
          ]),
        ),
      );
    }
    if (path.startsWith('/workflows/versions/') && method === 'GET') {
      return route.fulfill(envelope(e2eWorkflowVersion(id)));
    }
    if (path.startsWith('/workflows/versions/') && method === 'POST' && path.endsWith('/validate')) {
      return route.fulfill(envelope({ workflowVersionId: id('wfv', 400), valid: true, errors: 0, warnings: 0, issues: [], checkedAt: new Date().toISOString() }));
    }
    if (path.startsWith('/workflows/') && path.endsWith('/versions') && method === 'GET') {
      return route.fulfill(envelope(pageOf([e2eWorkflowVersion(id)])));
    }
    if (path.startsWith('/workflows/') && path.endsWith('/versions') && method === 'POST') {
      return route.fulfill(envelope(e2eWorkflowVersion(id)));
    }
    if (path.startsWith('/workflows/')) {
      return route.fulfill(
        envelope({
          id: id('wfd', 40),
          workspaceId: WS,
          name: 'Incident triage pipeline',
          description: 'Signal → research → verification → report.',
          latestVersionId: id('wfv', 400),
          version: 4,
          status: 'published',
          updatedAt: iso(500),
          createdBy: 'user_ada',
        }),
      );
    }

    // ----------------------------------------------------------------- runs
    if (path === '/runs' && method === 'GET') {
      return route.fulfill(envelope(pageOf([e2eRun(id, ORG, WS)])));
    }
    if (path.startsWith('/runs/') && path.endsWith('/events')) {
      return route.fulfill(envelope(pageOf(e2eEvents(id))));
    }
    if (path.startsWith('/runs/') && path.endsWith('/agents')) {
      return route.fulfill(envelope(pageOf([{ id: id('arun', 1), runId: id('run', 60), nodeId: id('wfn', 4), agentId: id('agt', 30), agentVersionId: id('agv', 300), state: 'completed', toolRunIds: [], costUsd: 0.3, tokens: 1000, startedAt: iso(60), endedAt: iso(50) }])));
    }
    if (path.startsWith('/runs/') && path.endsWith('/tools')) {
      return route.fulfill(envelope(pageOf([])));
    }
    if (path.startsWith('/runs/')) {
      return route.fulfill(envelope(e2eRun(id, ORG, WS)));
    }

    // --------------------------------------------------------------- traces
    if (path === '/traces' && method === 'GET') {
      return route.fulfill(envelope(pageOf([e2eTrace(id, ORG)])));
    }
    if (path.startsWith('/traces/')) {
      return route.fulfill(envelope(e2eTrace(id, ORG)));
    }

    // -------------------------------------------------------------- policies
    if (path === '/policies/current') return route.fulfill(envelope(e2ePolicy(id, ORG)));
    if (path === '/policies' && method === 'GET') return route.fulfill(envelope(pageOf([e2ePolicy(id, ORG)])));
    if (path === '/policies/emergency-stop' && method === 'POST') {
      const policy = e2ePolicy(id, ORG);
      policy.emergencyStop = { active: true, activatedAt: new Date().toISOString(), activatedBy: 'user_ada', reason: 'e2e test halt' };
      return route.fulfill(envelope(policy));
    }
    if (path === '/policies/emergency-stop/release') {
      return route.fulfill(envelope(e2ePolicy(id, ORG)));
    }

    // ------------------------------------------------------------- approvals
    if (path === '/approvals' && method === 'GET') {
      return route.fulfill(
        envelope(
          pageOf([
            {
              id: id('apr', 70),
              organizationId: ORG,
              runId: id('run', 60),
              nodeId: id('wfn', 7),
              operation: {
                toolId: 'tool.postgres_query',
                summary: 'Query plant telemetry for the incident window',
                arguments: { query: 'SELECT 1' },
                fingerprint: 'fp_e2e_001',
              },
              requestedBy: 'run_e2e',
              requestedAt: iso(30),
              expiresAt: new Date(NOW + 3_600_000).toISOString(),
              state: 'pending',
              policyVersion: 6,
              requiredApprovals: 1,
              approvals: [],
            },
          ]),
        ),
      );
    }
    if (path.includes('/approvals/') && path.endsWith('/decision')) {
      const approval = { id: path.split('/')[3], state: 'approved', decidedBy: 'user_ada', decidedAt: new Date().toISOString() };
      return route.fulfill(envelope(approval));
    }

    // ----------------------------------------------------------------- usage
    if (path === '/usage/summary') {
      return route.fulfill(
        envelope({
          windowDays: 30,
          totalCostUsd: 120,
          totalTokens: 100_000,
          promptTokens: 80_000,
          completionTokens: 20_000,
          runCount: 42,
          daily: [],
          byWorkspace: [],
          topAgents: [],
          pricingConfigVersion: 'pricing-e2e',
        }),
      );
    }
    if (path === '/usage/records') return route.fulfill(envelope(pageOf([])));
    if (path === '/usage/pricing') {
      return route.fulfill(envelope({ version: 'pricing-e2e', effectiveFrom: iso(1000), entries: [] }));
    }

    // ------------------------------------------------------------------ audit
    if (path === '/audit') {
      return route.fulfill(
        envelope(
          pageOf([
            {
              id: id('aud', 1),
              organizationId: ORG,
              actorId: 'user_ada',
              actorType: 'user',
              action: 'policy.activated',
              targetType: 'policy',
              targetId: id('pol', 90),
              outcome: 'success',
              occurredAt: iso(100),
            },
          ]),
        ),
      );
    }

    // ----------------------------------------------------------------- health
    if (path === '/platform/health') {
      return route.fulfill(envelope({ status: 'ok', version: 'e2e', uptimeSeconds: 100, dependencies: [], correlationId: 'e2e_fixture' }));
    }

    // ------------------------------------------------------------- evaluations
    if (path === '/evaluations/suites') return route.fulfill(envelope(pageOf([])));
    if (path.startsWith('/evaluations/runs/') && path.endsWith('/compare')) {
      return route.fulfill(
        envelope({
          evaluationRunId: path.split('/')[4],
          candidates: [{ label: 'candidate-a', agentVersionId: id('agv', 300) }],
          metrics: [{ type: 'completion_accuracy', higherIsBetter: true, byCandidate: { 'candidate-a': 0.9 }, winner: 'candidate-a' }],
          cases: [
            {
              caseId: id('esc', 1),
              caseName: 'Standard triage',
              byCandidate: { 'candidate-a': { passed: true, score: 0.9, latencyMs: 8000, costUsd: 0.2, evidence: ['cited source 1'] } },
            },
          ],
        }),
      );
    }
    if (path.startsWith('/evaluations/runs/')) {
      return route.fulfill(
        envelope({
          id: path.split('/').pop(),
          suiteId: id('esu', 1),
          organizationId: ORG,
          candidates: [{ label: 'candidate-a', agentVersionId: id('agv', 300) }],
          state: 'completed',
          results: [],
          startedAt: iso(100),
          summary: {},
        }),
      );
    }
    if (path === '/context/sources') return route.fulfill(envelope(pageOf([])));
    if (path === '/missions' && method === 'GET') return route.fulfill(envelope(pageOf([])));
    if (path === '/missions/templates') return route.fulfill(envelope(pageOf([])));
    if (path === '/connectors' && method === 'GET') return route.fulfill(envelope(pageOf([])));
    if (path === '/connectors/catalog') return route.fulfill(envelope(pageOf([])));

    // Fallback: empty success so pages render honest empty states.
    return route.fulfill(envelope(pageOf([])));
  });
}

// ---------------------------------------------------------------------------
// Fixture payload builders (shared by specs that assert on content)
// ---------------------------------------------------------------------------

function e2eRun(id: (p: string, n: number) => any, orgId: string, workspaceId: string) {
  return {
    id: id('run', 60),
    organizationId: orgId,
    workspaceId,
    missionId: id('mis', 1),
    workflowVersionId: id('wfv', 400),
    state: 'running',
    mode: 'prepared',
    startedAt: iso(24),
    agentRunIds: [id('arun', 1)],
    approvalIds: [],
    cost: {
      totalCostUsd: 0.42,
      promptTokens: 12_400,
      completionTokens: 3_100,
      totalTokens: 15_500,
      byAgent: {},
      pricingConfigVersion: 'pricing-e2e',
    },
    createdBy: 'user_ada',
    correlationId: id('req', 900),
  };
}

function e2eEvents(id: (p: string, n: number) => any) {
  const types = [
    'run.created', 'run.started', 'node.entered', 'agent.started', 'tool.started',
    'tool.completed', 'agent.completed', 'node.exited', 'approval.requested', 'run.completed',
  ];
  return types.map((type, i) => ({
    eventId: id('evt', 700 + i),
    schemaVersion: 1,
    type,
    sequence: i + 1,
    occurredAt: new Date(NOW - (20 - i) * 60_000).toISOString(),
    organizationId: id('org', 1),
    runId: id('run', 60),
    nodeId: id('wfn', 4),
    correlationId: id('req', 900),
  }));
}

function e2eTrace(id: (p: string, n: number) => any, orgId: string) {
  return {
    id: id('trc', 80),
    runId: id('run', 60),
    organizationId: orgId,
    workflowVersionId: id('wfv', 400),
    startedAt: iso(24),
    endedAt: iso(20),
    status: 'completed',
    events: e2eEvents(id).slice(0, 8).map((e) => ({
      eventId: e.eventId,
      sequence: e.sequence,
      type: e.type,
      occurredAt: e.occurredAt,
      nodeId: e.nodeId,
      durationMs: e.type === 'tool.completed' ? 4200 : undefined,
    })),
    cost: {
      totalCostUsd: 0.3,
      promptTokens: 9000,
      completionTokens: 2000,
      totalTokens: 11_000,
      byAgent: {},
      pricingConfigVersion: 'pricing-e2e',
    },
  };
}

function e2eWorkflowVersion(id: (p: string, n: number) => any) {
  return {
    id: id('wfv', 400),
    definitionId: id('wfd', 40),
    workspaceId: id('wsp', 10),
    version: 4,
    status: 'published',
    graph: {
      nodes: [
        { id: id('wfn', 1), kind: 'trigger', name: 'Manual trigger', position: { x: 20, y: 100, z: 0 }, config: {}, triggerType: 'manual' },
        { id: id('wfn', 2), kind: 'agent', name: 'Triage analyst', position: { x: 240, y: 100, z: 0 }, config: {}, agentId: id('agt', 30), agentVersionId: id('agv', 300), toolIds: [] },
        { id: id('wfn', 3), kind: 'output', name: 'Report', position: { x: 460, y: 100, z: 0 }, config: {}, format: 'markdown' },
      ],
      edges: [
        { id: id('wfe', 1), sourceId: id('wfn', 1), targetId: id('wfn', 2), type: 'control', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
        { id: id('wfe', 2), sourceId: id('wfn', 2), targetId: id('wfn', 3), type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      ],
    },
    contentHash: 'wf_e2e',
    createdAt: iso(500),
    createdBy: 'user_ada',
  };
}

function e2ePolicy(id: (p: string, n: number) => any, orgId: any): OrganizationPolicy {
  return {
    id: id('pol', 90),
    organizationId: orgId,
    version: 6,
    status: 'active',
    defaultExecutionLevel: 'review',
    allowedProviders: ['anthropic'],
    allowedToolIds: [],
    deniedToolIds: [],
    rules: [
      { id: 'rule_read', resource: 'context:cdoc_*', actions: ['read'], maxExecutionLevel: 'review', requiresApproval: false, requiredRoles: [] },
      { id: 'rule_deploy', resource: 'tool.deploy_*', actions: ['execute'], maxExecutionLevel: 'execute', requiresApproval: true, requiredRoles: ['admin'] },
    ],
    budget: { dailyUsd: 40, monthlyUsd: 600, perRunUsd: 15 },
    emergencyStop: { active: false },
    createdAt: iso(5000),
    updatedAt: iso(400),
    contentHash: 'pol_e2e_000',
  };
}
