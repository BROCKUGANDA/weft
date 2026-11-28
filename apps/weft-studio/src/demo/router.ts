/**
 * Demo request router — resolves contract endpoints against src/demo fixtures.
 *
 * Active ONLY when NEXT_PUBLIC_WEFT_DEMO_MODE=true (checked in lib/api/client).
 * Every response surface that renders this data carries a visible
 * "Demo fixture" label, so fixtures can never masquerade as live data.
 *
 * Returns the unwrapped `data` value; the client wraps it into ApiSuccess.
 */

import type { HttpMethod } from '@weft/api-contracts';
import type { Paginated } from '@weft/shared-types';
import * as fx from './fixtures';

function page<T>(data: T[], limit = 50): Paginated<T> {
  return { data, page: { limit, total: data.length, hasMore: false } };
}

function notFound(path: string): never {
  throw new Error(`Demo fixture router has no handler for ${path}`);
}

export async function demoRequest<T>(method: HttpMethod, resolvedPath: string, body: unknown): Promise<T> {
  // Simulated latency keeps loading/skeleton states honest during reviews.
  await new Promise((resolve) => setTimeout(resolve, 90));
  const [pathPart] = resolvedPath.split('?');
  if (!pathPart) notFound(resolvedPath);
  const path = pathPart as string;
  const segments = path.split('/').filter(Boolean).slice(2); // drop api/v1
  const [head, second, third, fourth] = segments;
  const m = `${method.toUpperCase()} /${segments.join('/')}`;

  // ---------------------------------------------------------------- auth
  if (m === 'POST /auth/sessions') return structuredClone(fx.demoSession) as T;
  if (m === 'POST /auth/sessions/refresh') return structuredClone(fx.demoSession) as T;
  if (m === 'POST /auth/sessions/revoke') return undefined as T;
  if (m === 'GET /auth/me') return structuredClone(fx.demoUser) as T;

  // --------------------------------------------------------- organizations
  if (m === 'GET /organizations') return page(structuredClone(fx.demoOrganizations)) as T;
  if (head === 'organizations' && second && !third && method === 'get') {
    const org = fx.demoOrganizations.find((o) => o.id === second);
    if (!org) notFound(path);
    return structuredClone(org) as T;
  }
  if (head === 'organizations' && second && !third && method === 'patch') {
    const org = fx.demoOrganizations.find((o) => o.id === second);
    if (!org) notFound(path);
    Object.assign(org.settings, (body as { settings?: object })?.settings ?? {});
    return structuredClone(org) as T;
  }
  if (head === 'organizations' && third === 'members' && !fourth && method === 'get') {
    return page(structuredClone(fx.demoMemberships)) as T;
  }
  if (head === 'organizations' && third === 'members' && !fourth && method === 'post') {
    const invite = body as { userId?: string };
    return {
      id: fx.demoId('mem', 90),
      organizationId: second,
      userId: invite.userId ?? 'user_new',
      role: 'viewer',
      createdAt: new Date().toISOString(),
    } as T;
  }
  if (head === 'organizations' && third === 'members' && fourth && method === 'patch') {
    const membership = fx.demoMemberships.find((x) => x.id === fourth);
    if (membership) (membership as { role?: string }).role = (body as { role?: string }).role ?? membership.role;
    return structuredClone(membership) as T;
  }
  if (head === 'organizations' && third === 'members' && fourth && method === 'delete') {
    return undefined as T;
  }

  // -------------------------------------------------------------- workspaces
  if (m === 'GET /workspaces') return page(structuredClone(fx.demoWorkspaces)) as T;
  if (m === 'POST /workspaces') {
    const create = body as { name?: string; description?: string };
    return {
      id: fx.demoId('wsp', 99),
      name: create.name ?? 'New workspace',
      description: create.description ?? '',
      createdAt: new Date().toISOString(),
      createdBy: 'user_ada',
    } as T;
  }
  if (head === 'workspaces' && second && !third) {
    const workspace = fx.demoWorkspaces.find((w) => w.id === second);
    if (!workspace) notFound(path);
    return structuredClone(workspace) as T;
  }

  // ---------------------------------------------------------------- missions
  if (m === 'GET /missions') return page(structuredClone(fx.demoMissionSpecs)) as T;
  if (m === 'POST /missions') {
    const spec = body as Record<string, any>;
    return {
      missionId: fx.demoId('mis', 29),
      versionId: fx.demoId('misv', 290),
      organizationId: fx.DEMO_ORG_ID,
      workspaceId: fx.DEMO_WORKSPACE_ID,
      objective: spec.objective ?? 'Untitled mission',
      desiredOutputs: spec.desiredOutputs ?? [],
      constraints: spec.constraints ?? [],
      availableSources: spec.availableSources ?? [],
      allowedToolIds: spec.allowedToolIds ?? [],
      budget: spec.budget ?? { amountUsd: 5, currency: 'USD' },
      riskProfile: spec.riskProfile ?? 'medium',
      approvalRequirements: spec.approvalRequirements ?? { required: false, requiredApprovals: 1, roles: [] },
      executionMode: spec.executionMode ?? 'simulation',
      ownerId: 'user_ada',
      version: 1,
      createdAt: new Date().toISOString(),
    } as T;
  }
  if (head === 'missions' && second === 'templates') return page(structuredClone(fx.demoMissionTemplates)) as T;
  if (head === 'missions' && third === 'plan' && method === 'get') {
    return structuredClone(fx.demoMissionPlan) as T;
  }
  if (head === 'missions' && third === 'plan' && method === 'post') {
    return structuredClone(fx.demoMissionPlan) as T;
  }
  if (head === 'missions' && second && !third) {
    const mission = fx.demoMissionSpecs.find((x) => x.missionId === second);
    if (!mission) notFound(path);
    return structuredClone(mission) as T;
  }

  // ------------------------------------------------------------------ agents
  if (m === 'GET /agents') return page(structuredClone(fx.demoAgents)) as T;
  if (m === 'GET /agents/templates') return page(structuredClone(fx.demoAgentTemplates)) as T;
  if (head === 'agents' && third === 'versions') return page(structuredClone(fx.demoAgentVersions.filter((v) => v.agentId === second))) as T;
  if (head === 'agents' && third === 'metrics') return structuredClone(fx.demoAgentMetrics) as T;
  if (head === 'agents' && third === 'validate') {
    return {
      workflowVersionId: second,
      valid: true,
      errors: 0,
      warnings: 1,
      issues: [
        { code: 'UNCONNECTED_NODE', severity: 'warning', message: 'Agent has no evaluation profile attached yet.' },
      ],
      checkedAt: new Date().toISOString(),
    } as T;
  }
  if (head === 'agents' && (third === 'clone' || third === 'publish')) {
    const agent = fx.demoAgents.find((a) => a.id === second);
    return structuredClone(agent) as T;
  }
  if (head === 'agents' && second && !third) {
    const agent = fx.demoAgents.find((a) => a.id === second);
    if (!agent) notFound(path);
    return structuredClone(agent) as T;
  }

  // --------------------------------------------------------------- workflows
  if (m === 'GET /workflows') return page(structuredClone(fx.demoWorkflowDefinitions)) as T;
  if (head === 'workflows' && second === 'versions' && third && method === 'get') {
    const version = fx.demoWorkflowVersions.find((v) => v.id === third) ?? fx.demoWorkflowVersion;
    return structuredClone(version) as T;
  }
  if (head === 'workflows' && second === 'versions' && third && method === 'post') {
    return structuredClone({ ...fx.demoWorkflowVersion, graph: (body as { graph?: object })?.graph ?? fx.demoWorkflowVersion.graph, version: 5, status: 'draft' }) as T;
  }
  if (head === 'workflows' && second && third === 'versions' && method === 'get') {
    return page(structuredClone(fx.demoWorkflowVersions)) as T;
  }
  if (head === 'workflows' && second && third === 'versions' && method === 'post') {
    return structuredClone({ ...fx.demoWorkflowVersion, version: 5, status: 'draft' }) as T;
  }
  if (head === 'workflows' && third && second === 'versions') {
    return structuredClone(fx.demoWorkflowVersion) as T;
  }
  if (head === 'workflows' && second && !third && method === 'get') {
    const definition = fx.demoWorkflowDefinitions.find((w) => w.id === second);
    if (!definition) notFound(path);
    return structuredClone(definition) as T;
  }

  // -------------------------------------------------------------- connectors
  if (m === 'GET /connectors') return page(structuredClone(fx.demoConnectorInstances)) as T;
  if (m === 'GET /connectors/catalog') return page(structuredClone(fx.demoConnectorCatalog)) as T;
  if (head === 'connectors' && third === 'test') {
    return {
      connectorId: second,
      state: 'authorized',
      latencyMs: 142,
      checkedAt: new Date().toISOString(),
      message: 'Handshake succeeded against the provider.',
    } as T;
  }
  if (head === 'connectors' && (third === 'rotate' || third === 'revoke')) {
    const connector = fx.demoConnectorInstances.find((c) => c.id === second);
    return structuredClone(connector) as T;
  }
  if (head === 'connectors' && third === 'usage') return structuredClone(fx.demoConnectorUsage) as T;
  if (head === 'connectors' && second && !third) {
    const connector = fx.demoConnectorInstances.find((c) => c.id === second);
    if (!connector) notFound(path);
    return structuredClone(connector) as T;
  }

  // ------------------------------------------------------------------ context
  if (m === 'GET /context/sources') return page(structuredClone(fx.demoContextSources)) as T;
  if (head === 'context' && second === 'sources' && third && fourth === 'documents') {
    return page(structuredClone(fx.demoContextDocuments.filter((d) => d.sourceId === third))) as T;
  }
  if (head === 'context' && second === 'sources' && third && method === 'delete') return undefined as T;
  if (head === 'context' && second === 'sources' && third && method === 'get') {
    const source = fx.demoContextSources.find((s) => s.id === third);
    return structuredClone(source) as T;
  }

  // --------------------------------------------------------------------- runs
  if (m === 'GET /runs') return page(structuredClone(fx.demoRuns)) as T;
  if (head === 'runs' && third === 'events') return page(structuredClone(fx.demoRunEvents)) as T;
  if (head === 'runs' && third === 'agents') return page(structuredClone(fx.demoAgentRuns)) as T;
  if (head === 'runs' && third === 'tools') return page(structuredClone(fx.demoToolRuns)) as T;
  if (head === 'runs' && fourth === 'payloads') return structuredClone(fx.demoPayload) as T;
  if (head === 'runs' && third === 'control') {
    const run = fx.demoRuns.find((r) => r.id === second);
    const action = (body as { action?: string })?.action;
    if (run && action === 'pause') run.state = 'paused';
    if (run && action === 'resume') run.state = 'running';
    if (run && action === 'cancel') run.state = 'cancelled';
    return structuredClone(run) as T;
  }
  if (head === 'runs' && second && !third) {
    const run = fx.demoRuns.find((r) => r.id === second);
    if (!run) notFound(path);
    return structuredClone(run) as T;
  }

  // ------------------------------------------------------------------- traces
  if (m === 'GET /traces') return page(structuredClone(fx.demoTraces)) as T;
  if (head === 'traces' && second && !third) {
    const trace = fx.demoTraces.find((t) => t.id === second);
    if (!trace) notFound(path);
    return structuredClone(trace) as T;
  }

  // ------------------------------------------------------------------ replays
  if (head === 'replays' && third === 'checkpoints') {
    return structuredClone(fx.demoReplayTimeline.checkpoints) as T;
  }
  if (head === 'replays' && second && third === 'branch') {
    const run = fx.demoRuns.find((r) => r.id === second) ?? fx.demoRuns[0];
    return structuredClone({ ...run, id: fx.demoId('run', 79), state: 'queued', startedAt: undefined, endedAt: undefined }) as T;
  }
  if (head === 'replays' && second && !third) {
    return structuredClone(fx.demoReplayTimeline) as T;
  }

  // --------------------------------------------------------------- evaluations
  if (m === 'GET /evaluations/suites') return page(structuredClone(fx.demoEvaluationSuites)) as T;
  if (head === 'evaluations' && second === 'suites' && third && !fourth) {
    const suite = fx.demoEvaluationSuites.find((s) => s.id === third);
    if (!suite) notFound(path);
    return structuredClone(suite) as T;
  }
  if (head === 'evaluations' && second === 'runs' && third && fourth === 'compare') {
    return structuredClone(fx.demoEvaluationComparison) as T;
  }
  if (head === 'evaluations' && second === 'runs' && third && !fourth) {
    return structuredClone(fx.demoEvaluationRun) as T;
  }

  // ------------------------------------------------------------------ policies
  if (m === 'GET /policies') return page([structuredClone(fx.demoPolicy)]) as T;
  if (m === 'GET /policies/current') return structuredClone(fx.demoPolicy) as T;
  if (m === 'POST /policies/emergency-stop') {
    fx.demoPolicy.emergencyStop = {
      active: true,
      activatedAt: new Date().toISOString(),
      activatedBy: 'user_ada',
      reason: (body as { reason?: string })?.reason ?? 'Emergency stop activated from WEFT Studio',
    };
    return structuredClone(fx.demoPolicy) as T;
  }
  if (m === 'POST /policies/emergency-stop/release') {
    fx.demoPolicy.emergencyStop = { active: false };
    return structuredClone(fx.demoPolicy) as T;
  }
  if (head === 'policies' && third === 'activate') return structuredClone(fx.demoPolicy) as T;

  // ----------------------------------------------------------------- approvals
  if (m === 'GET /approvals') return page(structuredClone(fx.demoApprovals)) as T;
  if (head === 'approvals' && third === 'decision') {
    const approval = fx.demoApprovals.find((a) => a.id === second);
    if (approval) {
      const decision = body as { decision?: 'approved' | 'rejected' };
      approval.state = decision.decision ?? 'approved';
      approval.decidedBy = 'user_ada';
      approval.decidedAt = new Date().toISOString();
    }
    return structuredClone(approval) as T;
  }
  if (head === 'approvals' && second && !third) {
    const approval = fx.demoApprovals.find((a) => a.id === second);
    if (!approval) notFound(path);
    return structuredClone(approval) as T;
  }

  // -------------------------------------------------------------------- usage
  if (m === 'GET /usage/summary') return structuredClone(fx.demoUsageSummary) as T;
  if (m === 'GET /usage/records') return page(structuredClone(fx.demoUsageRecords)) as T;
  if (m === 'GET /usage/pricing') return structuredClone(fx.demoPricing) as T;

  // ------------------------------------------------------------ collaboration
  if (m === 'POST /collaboration/sessions') return structuredClone(fx.demoCollaborationSession) as T;
  if (head === 'collaboration' && third === 'conflicts') {
    return structuredClone(fx.demoSyncConflicts.filter((c) => c.sessionId === second)) as T;
  }
  if (head === 'collaboration' && third === 'resolve') {
    const conflict = fx.demoSyncConflicts[0];
    if (!conflict) return undefined as T;
    conflict.resolvedAt = new Date().toISOString();
    conflict.resolvedBy = 'user_ada';
    return structuredClone(conflict) as T;
  }
  if (head === 'collaboration' && second && !third) {
    return structuredClone(fx.demoCollaborationSession) as T;
  }

  // -------------------------------------------------------------------- audit
  if (m === 'GET /audit') return page(structuredClone(fx.demoAuditEvents)) as T;

  // ------------------------------------------------------------------ platform
  if (m === 'GET /platform/health') return structuredClone(fx.demoHealth) as T;

  notFound(path);
}
