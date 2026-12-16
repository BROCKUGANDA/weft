/**
 * Route builder derived from `@weft/api-contracts` — the endpoint table is the
 * only sanctioned way to add endpoints, so the client resolves every URL
 * through it and refuses to call anything the contract does not declare.
 */

import { ENDPOINTS, type HttpMethod } from '@weft/api-contracts';

export interface ApiCall {
  method: HttpMethod;
  /** Contract path with `{placeholders}`, e.g. `/agents/{agentId}`. */
  path: string;
  params: Record<string, string>;
  query?: Record<string, unknown>;
}

export interface ApiEndpoint {
  method: HttpMethod;
  path: string;
}

/** Resolves `{param}` placeholders against concrete values. */
export function buildPath(
  path: string,
  params: Record<string, string> = {},
  query: Record<string, unknown> = {},
): string {
  const missing: string[] = [];
  let resolved = path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined || value === '') missing.push(name);
    return encodeURIComponent(String(value ?? ''));
  });
  if (missing.length > 0) {
    throw new Error(`Missing path parameters for ${path}: ${missing.join(', ')}`);
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  if (qs) resolved = `${resolved}?${qs}`;
  return resolved;
}

/** Fails fast when a route drifts from the contract. */
function assertEndpointExists(method: HttpMethod, path: string): void {
  const found = ENDPOINTS.some((e) => e.method === method && e.path === path);
  if (!found) {
    throw new Error(`Route ${method.toUpperCase()} ${path} is not in the WEFT API contract`);
  }
}

function call(
  method: HttpMethod,
  path: string,
  params: Record<string, string> = {},
  query?: Record<string, unknown>,
): ApiCall {
  assertEndpointExists(method, path);
  return { method, path, params, query };
}

/** Named helpers per contract group. Each is validated against ENDPOINTS. */
export const routes = {
  auth: {
    createSession: () => call('post', '/auth/sessions'),
    refresh: () => call('post', '/auth/sessions/refresh'),
    revoke: () => call('post', '/auth/sessions/revoke'),
    me: () => call('get', '/auth/me'),
  },
  organizations: {
    list: (query?: Record<string, unknown>) => call('get', '/organizations', {}, query),
    create: () => call('post', '/organizations'),
    get: (orgId: string) => call('get', '/organizations/{orgId}', { orgId }),
    update: (orgId: string) => call('patch', '/organizations/{orgId}', { orgId }),
    members: (orgId: string, query?: Record<string, unknown>) =>
      call('get', '/organizations/{orgId}/members', { orgId }, query),
    inviteMember: (orgId: string) => call('post', '/organizations/{orgId}/members', { orgId }),
    changeMemberRole: (orgId: string, membershipId: string) =>
      call('patch', '/organizations/{orgId}/members/{membershipId}', { orgId, membershipId }),
    removeMember: (orgId: string, membershipId: string) =>
      call('delete', '/organizations/{orgId}/members/{membershipId}', { orgId, membershipId }),
  },
  workspaces: {
    list: (query?: Record<string, unknown>) => call('get', '/workspaces', {}, query),
    create: () => call('post', '/workspaces'),
    get: (workspaceId: string) => call('get', '/workspaces/{workspaceId}', { workspaceId }),
    update: (workspaceId: string) => call('patch', '/workspaces/{workspaceId}', { workspaceId }),
  },
  missions: {
    list: (query?: Record<string, unknown>) => call('get', '/missions', {}, query),
    create: () => call('post', '/missions'),
    get: (missionId: string) => call('get', '/missions/{missionId}', { missionId }),
    plan: (missionId: string) => call('post', '/missions/{missionId}/plan', { missionId }),
    planProgress: (missionId: string) => call('get', '/missions/{missionId}/plan', { missionId }),
    templates: (query?: Record<string, unknown>) => call('get', '/missions/templates', {}, query),
  },
  agents: {
    list: (query?: Record<string, unknown>) => call('get', '/agents', {}, query),
    create: () => call('post', '/agents'),
    get: (agentId: string) => call('get', '/agents/{agentId}', { agentId }),
    saveDraft: (agentId: string) => call('patch', '/agents/{agentId}', { agentId }),
    clone: (agentId: string) => call('post', '/agents/{agentId}/clone', { agentId }),
    validate: (agentId: string) => call('post', '/agents/{agentId}/validate', { agentId }),
    publish: (agentId: string) => call('post', '/agents/{agentId}/publish', { agentId }),
    versions: (agentId: string, query?: Record<string, unknown>) =>
      call('get', '/agents/{agentId}/versions', { agentId }, query),
    metrics: (agentId: string) => call('get', '/agents/{agentId}/metrics', { agentId }),
    templates: (query?: Record<string, unknown>) => call('get', '/agents/templates', {}, query),
  },
  workflows: {
    list: (query?: Record<string, unknown>) => call('get', '/workflows', {}, query),
    get: (workflowId: string) => call('get', '/workflows/{workflowId}', { workflowId }),
    getVersion: (workflowVersionId: string) =>
      call('get', '/workflows/versions/{workflowVersionId}', { workflowVersionId }),
    saveVersion: (workflowId: string) => call('post', '/workflows/{workflowId}/versions', { workflowId }),
    versions: (workflowId: string, query?: Record<string, unknown>) =>
      call('get', '/workflows/{workflowId}/versions', { workflowId }, query),
    validateVersion: (workflowVersionId: string) =>
      call('post', '/workflows/versions/{workflowVersionId}/validate', { workflowVersionId }),
    publishVersion: (workflowVersionId: string) =>
      call('post', '/workflows/versions/{workflowVersionId}/publish', { workflowVersionId }),
  },
  connectors: {
    list: (query?: Record<string, unknown>) => call('get', '/connectors', {}, query),
    catalog: (query?: Record<string, unknown>) => call('get', '/connectors/catalog', {}, query),
    connect: () => call('post', '/connectors'),
    get: (connectorId: string) => call('get', '/connectors/{connectorId}', { connectorId }),
    test: (connectorId: string) => call('post', '/connectors/{connectorId}/test', { connectorId }),
    rotate: (connectorId: string) => call('post', '/connectors/{connectorId}/rotate', { connectorId }),
    revoke: (connectorId: string) => call('post', '/connectors/{connectorId}/revoke', { connectorId }),
    usage: (connectorId: string) => call('get', '/connectors/{connectorId}/usage', { connectorId }),
  },
  context: {
    sources: (query?: Record<string, unknown>) => call('get', '/context/sources', {}, query),
    createSource: () => call('post', '/context/sources'),
    deleteSource: (sourceId: string) => call('delete', '/context/sources/{sourceId}', { sourceId }),
    documents: (sourceId: string, query?: Record<string, unknown>) =>
      call('get', '/context/sources/{sourceId}/documents', { sourceId }, query),
  },
  runs: {
    list: (query?: Record<string, unknown>) => call('get', '/runs', {}, query),
    start: () => call('post', '/runs'),
    get: (runId: string) => call('get', '/runs/{runId}', { runId }),
    control: (runId: string) => call('post', '/runs/{runId}/control', { runId }),
    events: (runId: string, query?: Record<string, unknown>) =>
      call('get', '/runs/{runId}/events', { runId }, query),
    agents: (runId: string, query?: Record<string, unknown>) =>
      call('get', '/runs/{runId}/agents', { runId }, query),
    tools: (runId: string, query?: Record<string, unknown>) =>
      call('get', '/runs/{runId}/tools', { runId }, query),
    payload: (runId: string, payloadId: string) =>
      call('get', '/runs/{runId}/payloads/{payloadId}', { runId, payloadId }),
  },
  traces: {
    list: (query?: Record<string, unknown>) => call('get', '/traces', {}, query),
    get: (traceId: string) => call('get', '/traces/{traceId}', { traceId }),
  },
  replays: {
    timeline: (runId: string) => call('get', '/replays/{runId}', { runId }),
    checkpoints: (runId: string) => call('get', '/replays/{runId}/checkpoints', { runId }),
    branch: (runId: string) => call('post', '/replays/{runId}/branch', { runId }),
  },
  evaluations: {
    suites: (query?: Record<string, unknown>) => call('get', '/evaluations/suites', {}, query),
    createSuite: () => call('post', '/evaluations/suites'),
    suite: (suiteId: string) => call('get', '/evaluations/suites/{suiteId}', { suiteId }),
    startRun: () => call('post', '/evaluations/runs'),
    run: (evaluationRunId: string) =>
      call('get', '/evaluations/runs/{evaluationRunId}', { evaluationRunId }),
    compare: (evaluationRunId: string) =>
      call('get', '/evaluations/runs/{evaluationRunId}/compare', { evaluationRunId }),
  },
  policies: {
    list: (query?: Record<string, unknown>) => call('get', '/policies', {}, query),
    create: () => call('post', '/policies'),
    current: () => call('get', '/policies/current'),
    activate: (policyId: string) => call('post', '/policies/{policyId}/activate', { policyId }),
    emergencyStop: () => call('post', '/policies/emergency-stop'),
    emergencyStopRelease: () => call('post', '/policies/emergency-stop/release'),
  },
  approvals: {
    list: (query?: Record<string, unknown>) => call('get', '/approvals', {}, query),
    get: (approvalId: string) => call('get', '/approvals/{approvalId}', { approvalId }),
    decide: (approvalId: string) => call('post', '/approvals/{approvalId}/decision', { approvalId }),
  },
  usage: {
    summary: () => call('get', '/usage/summary'),
    records: (query?: Record<string, unknown>) => call('get', '/usage/records', {}, query),
    pricing: () => call('get', '/usage/pricing'),
  },
  billing: {
    get: () => call('get', '/billing'),
    checkout: () => call('post', '/billing/checkout'),
    verify: () => call('post', '/billing/verify'),
  },
  collaboration: {
    openSession: () => call('post', '/collaboration/sessions'),
    session: (sessionId: string) => call('get', '/collaboration/sessions/{sessionId}', { sessionId }),
    conflicts: (sessionId: string) =>
      call('get', '/collaboration/sessions/{sessionId}/conflicts', { sessionId }),
    resolve: (sessionId: string) =>
      call('post', '/collaboration/sessions/{sessionId}/resolve', { sessionId }),
  },
  audit: {
    list: (query?: Record<string, unknown>) => call('get', '/audit', {}, query),
  },
  platform: {
    health: () => call('get', '/platform/health'),
  },
} as const;
