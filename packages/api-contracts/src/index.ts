/**
 * The authoritative WEFT REST contract.
 *
 * Both the NestJS API and the Studio client are generated against this table.
 * Adding an endpoint here is the only sanctioned way to add one to the platform.
 */

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export type RequiredRole = 'owner' | 'admin' | 'operator' | 'reviewer' | 'viewer' | 'any';

export interface EndpointDefinition {
  method: HttpMethod;
  path: string;
  group: string;
  summary: string;
  requiredRole: RequiredRole;
  /** Zod schema export name used for the request body. */
  requestSchema?: string;
  /** Description of the success payload shape. */
  response: string;
  idempotent?: boolean;
  paginated?: boolean;
}

export const API_GROUPS = [
  'auth',
  'organizations',
  'workspaces',
  'missions',
  'agents',
  'workflows',
  'connectors',
  'context',
  'runs',
  'traces',
  'replays',
  'evaluations',
  'policies',
  'approvals',
  'usage',
  'billing',
  'collaboration',
  'audit',
  'platform',
] as const;

export type ApiGroup = (typeof API_GROUPS)[number];

export const API_BASE_PATH = '/api/v1';

export const ENDPOINTS: EndpointDefinition[] = [
  // ------------------------------------------------------------------- auth
  { method: 'post', path: '/auth/sessions', group: 'auth', summary: 'Create a session (OIDC exchange)', requiredRole: 'any', requestSchema: 'sessionCreateSchema', response: 'Session' },
  { method: 'post', path: '/auth/sessions/refresh', group: 'auth', summary: 'Refresh an access token', requiredRole: 'any', response: 'Session' },
  { method: 'post', path: '/auth/sessions/revoke', group: 'auth', summary: 'Revoke the current session', requiredRole: 'any', response: 'Empty' },
  { method: 'get', path: '/auth/me', group: 'auth', summary: 'Current user profile and memberships', requiredRole: 'any', response: 'UserProfile' },

  // ------------------------------------------------------------ organizations
  { method: 'get', path: '/organizations', group: 'organizations', summary: 'List organizations for the current user', requiredRole: 'any', response: 'Organization[]', paginated: true },
  { method: 'post', path: '/organizations', group: 'organizations', summary: 'Create an organization', requiredRole: 'any', response: 'Organization' },
  { method: 'get', path: '/organizations/{orgId}', group: 'organizations', summary: 'Get an organization', requiredRole: 'viewer', response: 'Organization' },
  { method: 'patch', path: '/organizations/{orgId}', group: 'organizations', summary: 'Update organization settings', requiredRole: 'admin', response: 'Organization' },
  { method: 'get', path: '/organizations/{orgId}/members', group: 'organizations', summary: 'List organization members', requiredRole: 'viewer', response: 'Membership[]', paginated: true },
  { method: 'post', path: '/organizations/{orgId}/members', group: 'organizations', summary: 'Invite a member', requiredRole: 'admin', response: 'Membership' },
  { method: 'patch', path: '/organizations/{orgId}/members/{membershipId}', group: 'organizations', summary: 'Change a member role', requiredRole: 'admin', response: 'Membership' },
  { method: 'delete', path: '/organizations/{orgId}/members/{membershipId}', group: 'organizations', summary: 'Remove a member', requiredRole: 'admin', response: 'Empty', idempotent: true },

  // -------------------------------------------------------------- workspaces
  { method: 'get', path: '/workspaces', group: 'workspaces', summary: 'List workspaces', requiredRole: 'viewer', response: 'Workspace[]', paginated: true },
  { method: 'post', path: '/workspaces', group: 'workspaces', summary: 'Create a workspace', requiredRole: 'operator', response: 'Workspace' },
  { method: 'get', path: '/workspaces/{workspaceId}', group: 'workspaces', summary: 'Get a workspace', requiredRole: 'viewer', response: 'Workspace' },
  { method: 'patch', path: '/workspaces/{workspaceId}', group: 'workspaces', summary: 'Update a workspace', requiredRole: 'operator', response: 'Workspace' },
  { method: 'delete', path: '/workspaces/{workspaceId}', group: 'workspaces', summary: 'Delete a workspace', requiredRole: 'owner', response: 'Empty', idempotent: true },

  // ---------------------------------------------------------------- missions
  { method: 'get', path: '/missions', group: 'missions', summary: 'List missions', requiredRole: 'viewer', response: 'Mission[]', paginated: true },
  { method: 'post', path: '/missions', group: 'missions', summary: 'Create a mission specification', requiredRole: 'operator', requestSchema: 'missionSpecSchema', response: 'MissionSpec' },
  { method: 'get', path: '/missions/{missionId}', group: 'missions', summary: 'Get a mission', requiredRole: 'viewer', response: 'MissionSpec' },
  { method: 'patch', path: '/missions/{missionId}', group: 'missions', summary: 'Update a mission', requiredRole: 'operator', response: 'MissionSpec' },
  { method: 'post', path: '/missions/{missionId}/plan', group: 'missions', summary: 'Generate a workflow proposal from a mission', requiredRole: 'operator', response: 'MissionPlan' },
  { method: 'get', path: '/missions/{missionId}/plan', group: 'missions', summary: 'Get the latest mission plan progress', requiredRole: 'viewer', response: 'MissionPlanProgress' },
  { method: 'get', path: '/missions/templates', group: 'missions', summary: 'List mission templates', requiredRole: 'viewer', response: 'MissionTemplate[]', paginated: true },
  { method: 'post', path: '/missions/templates', group: 'missions', summary: 'Create a mission template', requiredRole: 'operator', response: 'MissionTemplate' },

  // ------------------------------------------------------------------ agents
  { method: 'get', path: '/agents', group: 'agents', summary: 'List agents', requiredRole: 'viewer', response: 'Agent[]', paginated: true },
  { method: 'post', path: '/agents', group: 'agents', summary: 'Create an agent', requiredRole: 'operator', requestSchema: 'agentConfigSchema', response: 'Agent' },
  { method: 'get', path: '/agents/{agentId}', group: 'agents', summary: 'Get an agent with its current version', requiredRole: 'viewer', response: 'Agent' },
  { method: 'patch', path: '/agents/{agentId}', group: 'agents', summary: 'Create a new draft version of an agent', requiredRole: 'operator', requestSchema: 'agentConfigSchema', response: 'AgentVersion' },
  { method: 'post', path: '/agents/{agentId}/clone', group: 'agents', summary: 'Clone an agent', requiredRole: 'operator', response: 'Agent' },
  { method: 'post', path: '/agents/{agentId}/validate', group: 'agents', summary: 'Validate an agent configuration', requiredRole: 'viewer', response: 'ValidationReport' },
  { method: 'post', path: '/agents/{agentId}/publish', group: 'agents', summary: 'Publish an agent version', requiredRole: 'admin', response: 'AgentVersion' },
  { method: 'get', path: '/agents/{agentId}/versions', group: 'agents', summary: 'List agent versions', requiredRole: 'viewer', response: 'AgentVersion[]', paginated: true },
  { method: 'get', path: '/agents/{agentId}/metrics', group: 'agents', summary: 'Reliability metrics for an agent', requiredRole: 'viewer', response: 'ReliabilityMetrics' },
  { method: 'get', path: '/agents/templates', group: 'agents', summary: 'List agent templates', requiredRole: 'viewer', response: 'AgentTemplate[]', paginated: true },
  { method: 'post', path: '/agents/templates', group: 'agents', summary: 'Create an agent template', requiredRole: 'operator', response: 'AgentTemplate' },

  // --------------------------------------------------------------- workflows
  { method: 'get', path: '/workflows', group: 'workflows', summary: 'List workflow definitions', requiredRole: 'viewer', response: 'WorkflowDefinition[]', paginated: true },
  { method: 'post', path: '/workflows', group: 'workflows', summary: 'Create a workflow definition', requiredRole: 'operator', requestSchema: 'saveWorkflowSchema', response: 'WorkflowVersion' },
  { method: 'get', path: '/workflows/{workflowId}', group: 'workflows', summary: 'Get a workflow definition', requiredRole: 'viewer', response: 'WorkflowDefinition' },
  { method: 'post', path: '/workflows/{workflowId}/versions', group: 'workflows', summary: 'Save a new workflow version', requiredRole: 'operator', requestSchema: 'saveWorkflowSchema', response: 'WorkflowVersion' },
  { method: 'get', path: '/workflows/{workflowId}/versions', group: 'workflows', summary: 'List workflow versions', requiredRole: 'viewer', response: 'WorkflowVersion[]', paginated: true },
  { method: 'get', path: '/workflows/versions/{workflowVersionId}', group: 'workflows', summary: 'Get a workflow version with its graph', requiredRole: 'viewer', response: 'WorkflowVersion' },
  { method: 'post', path: '/workflows/versions/{workflowVersionId}/validate', group: 'workflows', summary: 'Validate a workflow graph', requiredRole: 'viewer', response: 'ValidationReport' },
  { method: 'post', path: '/workflows/versions/{workflowVersionId}/publish', group: 'workflows', summary: 'Publish a workflow version', requiredRole: 'admin', response: 'WorkflowVersion' },
  { method: 'post', path: '/workflows/versions/{workflowVersionId}/export', group: 'workflows', summary: 'Export a signed workflow bundle', requiredRole: 'viewer', response: 'SignedBundle' },
  { method: 'post', path: '/workflows/import', group: 'workflows', summary: 'Import a workflow bundle with compatibility checks', requiredRole: 'operator', response: 'WorkflowVersion' },
  { method: 'post', path: '/workflows/compare', group: 'workflows', summary: 'Compare two workflow versions', requiredRole: 'viewer', response: 'WorkflowDiff' },

  // ------------------------------------------------------------- connectors
  { method: 'get', path: '/connectors', group: 'connectors', summary: 'List connector instances', requiredRole: 'viewer', response: 'ConnectorInstance[]', paginated: true },
  { method: 'get', path: '/connectors/catalog', group: 'connectors', summary: 'List the connector catalog', requiredRole: 'viewer', response: 'ConnectorCatalogEntry[]', paginated: true },
  { method: 'post', path: '/connectors', group: 'connectors', summary: 'Connect a provider', requiredRole: 'operator', requestSchema: 'connectConnectorSchema', response: 'ConnectorInstance' },
  { method: 'get', path: '/connectors/{connectorId}', group: 'connectors', summary: 'Get a connector instance', requiredRole: 'viewer', response: 'ConnectorInstance' },
  { method: 'post', path: '/connectors/{connectorId}/test', group: 'connectors', summary: 'Test a connector against the provider', requiredRole: 'operator', response: 'ConnectorTestResult' },
  { method: 'post', path: '/connectors/{connectorId}/rotate', group: 'connectors', summary: 'Rotate credentials', requiredRole: 'admin', response: 'ConnectorInstance' },
  { method: 'post', path: '/connectors/{connectorId}/revoke', group: 'connectors', summary: 'Revoke credentials', requiredRole: 'admin', response: 'ConnectorInstance' },
  { method: 'delete', path: '/connectors/{connectorId}', group: 'connectors', summary: 'Remove a connector instance', requiredRole: 'admin', response: 'Empty', idempotent: true },
  { method: 'get', path: '/connectors/{connectorId}/usage', group: 'connectors', summary: 'Connector usage statistics', requiredRole: 'viewer', response: 'ConnectorUsage' },
  { method: 'get', path: '/connectors/{connectorId}/failures', group: 'connectors', summary: 'Connector failure history', requiredRole: 'viewer', response: 'ToolRun[]', paginated: true },

  // ---------------------------------------------------------------- context
  { method: 'get', path: '/context/sources', group: 'context', summary: 'List context sources', requiredRole: 'viewer', response: 'ContextSource[]', paginated: true },
  { method: 'post', path: '/context/sources', group: 'context', summary: 'Create a context source', requiredRole: 'operator', response: 'ContextSource' },
  { method: 'delete', path: '/context/sources/{sourceId}', group: 'context', summary: 'Delete a context source and its documents', requiredRole: 'operator', response: 'Empty', idempotent: true },
  { method: 'get', path: '/context/sources/{sourceId}/documents', group: 'context', summary: 'List documents in a source', requiredRole: 'viewer', response: 'ContextDocument[]', paginated: true },
  { method: 'post', path: '/context/sources/{sourceId}/documents', group: 'context', summary: 'Upload a document', requiredRole: 'operator', response: 'ContextDocument' },
  { method: 'post', path: '/context/query', group: 'context', summary: 'Retrieve context chunks with authorization applied', requiredRole: 'viewer', response: 'ContextChunk[]' },
  { method: 'get', path: '/memory', group: 'context', summary: 'List memory records', requiredRole: 'viewer', response: 'MemoryRecord[]', paginated: true },
  { method: 'delete', path: '/memory/{memoryId}', group: 'context', summary: 'Delete a memory record', requiredRole: 'operator', response: 'Empty', idempotent: true },

  // ------------------------------------------------------------------- runs
  { method: 'get', path: '/runs', group: 'runs', summary: 'List workflow runs', requiredRole: 'viewer', response: 'WorkflowRun[]', paginated: true },
  { method: 'post', path: '/runs', group: 'runs', summary: 'Start a workflow run', requiredRole: 'operator', requestSchema: 'startRunSchema', response: 'WorkflowRun', idempotent: true },
  { method: 'get', path: '/runs/{runId}', group: 'runs', summary: 'Get a run', requiredRole: 'viewer', response: 'WorkflowRun' },
  { method: 'post', path: '/runs/{runId}/control', group: 'runs', summary: 'Pause, resume, cancel or retry a run', requiredRole: 'operator', requestSchema: 'controlRunSchema', response: 'WorkflowRun' },
  { method: 'get', path: '/runs/{runId}/events', group: 'runs', summary: 'Replay the event history of a run', requiredRole: 'viewer', response: 'EventEnvelope[]', paginated: true },
  { method: 'get', path: '/runs/{runId}/agents', group: 'runs', summary: 'Agent runs within a run', requiredRole: 'viewer', response: 'AgentRun[]', paginated: true },
  { method: 'get', path: '/runs/{runId}/tools', group: 'runs', summary: 'Tool runs within a run', requiredRole: 'viewer', response: 'ToolRun[]', paginated: true },
  { method: 'get', path: '/runs/{runId}/payloads/{payloadId}', group: 'runs', summary: 'Fetch a redacted payload', requiredRole: 'viewer', response: 'Payload' },

  // ----------------------------------------------------------------- traces
  { method: 'get', path: '/traces', group: 'traces', summary: 'List trace records', requiredRole: 'viewer', response: 'TraceRecord[]', paginated: true },
  { method: 'get', path: '/traces/{traceId}', group: 'traces', summary: 'Get a trace record', requiredRole: 'viewer', response: 'TraceRecord' },
  { method: 'get', path: '/traces/{traceId}/export', group: 'traces', summary: 'Export a trace', requiredRole: 'viewer', response: 'TraceExport' },

  // ---------------------------------------------------------------- replays
  { method: 'get', path: '/replays/{runId}', group: 'replays', summary: 'Get a replayable event timeline for a run', requiredRole: 'viewer', response: 'ReplayTimeline' },
  { method: 'post', path: '/replays/{runId}/branch', group: 'replays', summary: 'Create a branch run from a checkpoint', requiredRole: 'operator', response: 'WorkflowRun' },
  { method: 'get', path: '/replays/{runId}/checkpoints', group: 'replays', summary: 'List retryable checkpoints', requiredRole: 'viewer', response: 'Checkpoint[]' },

  // ------------------------------------------------------------ evaluations
  { method: 'get', path: '/evaluations/suites', group: 'evaluations', summary: 'List evaluation suites', requiredRole: 'viewer', response: 'EvaluationSuite[]', paginated: true },
  { method: 'post', path: '/evaluations/suites', group: 'evaluations', summary: 'Create an evaluation suite', requiredRole: 'operator', requestSchema: 'evaluationSuiteSchema', response: 'EvaluationSuite' },
  { method: 'get', path: '/evaluations/suites/{suiteId}', group: 'evaluations', summary: 'Get an evaluation suite with cases', requiredRole: 'viewer', response: 'EvaluationSuite' },
  { method: 'post', path: '/evaluations/runs', group: 'evaluations', summary: 'Start an evaluation run comparing candidates', requiredRole: 'operator', requestSchema: 'evaluationRunSchema', response: 'EvaluationRun' },
  { method: 'get', path: '/evaluations/runs/{evaluationRunId}', group: 'evaluations', summary: 'Get an evaluation run with results', requiredRole: 'viewer', response: 'EvaluationRun' },
  { method: 'get', path: '/evaluations/runs/{evaluationRunId}/compare', group: 'evaluations', summary: 'Compare candidates in an evaluation run', requiredRole: 'viewer', response: 'EvaluationComparison' },
  { method: 'get', path: '/evaluations/runs/{evaluationRunId}/export', group: 'evaluations', summary: 'Export evaluation results', requiredRole: 'viewer', response: 'EvaluationExport' },

  // --------------------------------------------------------------- policies
  { method: 'get', path: '/policies', group: 'policies', summary: 'List policy versions', requiredRole: 'viewer', response: 'OrganizationPolicy[]', paginated: true },
  { method: 'post', path: '/policies', group: 'policies', summary: 'Create a policy version', requiredRole: 'admin', response: 'OrganizationPolicy' },
  { method: 'get', path: '/policies/current', group: 'policies', summary: 'Get the active policy', requiredRole: 'viewer', response: 'OrganizationPolicy' },
  { method: 'post', path: '/policies/{policyId}/activate', group: 'policies', summary: 'Activate a policy version', requiredRole: 'owner', response: 'OrganizationPolicy' },
  { method: 'post', path: '/policies/emergency-stop', group: 'policies', summary: 'Trigger the emergency stop', requiredRole: 'owner', response: 'OrganizationPolicy' },
  { method: 'post', path: '/policies/emergency-stop/release', group: 'policies', summary: 'Release the emergency stop', requiredRole: 'owner', response: 'OrganizationPolicy' },

  // -------------------------------------------------------------- approvals
  { method: 'get', path: '/approvals', group: 'approvals', summary: 'List approval requests', requiredRole: 'viewer', response: 'ApprovalRequest[]', paginated: true },
  { method: 'get', path: '/approvals/{approvalId}', group: 'approvals', summary: 'Get an approval request', requiredRole: 'viewer', response: 'ApprovalRequest' },
  { method: 'post', path: '/approvals/{approvalId}/decision', group: 'approvals', summary: 'Approve or reject a request', requiredRole: 'reviewer', requestSchema: 'approvalDecisionSchema', response: 'ApprovalRequest' },

  // ------------------------------------------------------------------ usage
  { method: 'get', path: '/usage/summary', group: 'usage', summary: 'Usage and cost summary', requiredRole: 'viewer', response: 'UsageSummary' },
  { method: 'get', path: '/usage/records', group: 'usage', summary: 'List usage records', requiredRole: 'viewer', response: 'UsageRecord[]', paginated: true },
  { method: 'get', path: '/usage/pricing', group: 'usage', summary: 'Get the versioned pricing configuration', requiredRole: 'viewer', response: 'PricingConfig' },

  // ---------------------------------------------------------------- billing
  { method: 'get', path: '/billing', group: 'billing', summary: 'Billing account, trial state and plans', requiredRole: 'viewer', response: 'BillingView' },
  { method: 'post', path: '/billing/checkout', group: 'billing', summary: 'Start a plan checkout (payment provider)', requiredRole: 'owner', requestSchema: 'billingCheckoutSchema', response: 'BillingCheckout' },
  { method: 'post', path: '/billing/verify', group: 'billing', summary: 'Verify a payment reference and activate the plan', requiredRole: 'owner', requestSchema: 'billingVerifySchema', response: 'BillingView' },

  // --------------------------------------------------------- collaboration
  { method: 'post', path: '/collaboration/sessions', group: 'collaboration', summary: 'Open a collaboration session', requiredRole: 'viewer', response: 'CollaborationSession' },
  { method: 'get', path: '/collaboration/sessions/{sessionId}', group: 'collaboration', summary: 'Get session state and presence', requiredRole: 'viewer', response: 'CollaborationSession' },
  { method: 'post', path: '/collaboration/sessions/{sessionId}/comments', group: 'collaboration', summary: 'Add a comment', requiredRole: 'viewer', response: 'Comment' },
  { method: 'post', path: '/collaboration/sessions/{sessionId}/annotations', group: 'collaboration', summary: 'Add an annotation', requiredRole: 'viewer', response: 'Annotation' },
  { method: 'get', path: '/collaboration/sessions/{sessionId}/conflicts', group: 'collaboration', summary: 'List synchronization conflicts', requiredRole: 'viewer', response: 'SyncConflict[]' },
  { method: 'post', path: '/collaboration/sessions/{sessionId}/resolve', group: 'collaboration', summary: 'Resolve a synchronization conflict', requiredRole: 'operator', response: 'SyncConflict' },

  // ------------------------------------------------------------------ audit
  { method: 'get', path: '/audit', group: 'audit', summary: 'Query the audit trail', requiredRole: 'admin', response: 'AuditEvent[]', paginated: true },
  { method: 'get', path: '/audit/export', group: 'audit', summary: 'Export the audit trail', requiredRole: 'admin', response: 'AuditExport' },

  // -------------------------------------------------------------- platform
  { method: 'get', path: '/platform/health', group: 'platform', summary: 'Service health and dependency status', requiredRole: 'any', response: 'Health' },
  { method: 'get', path: '/platform/diagnostics', group: 'platform', summary: 'Diagnostic bundle for technical users', requiredRole: 'admin', response: 'Diagnostics' },
];

export function endpointKey(endpoint: EndpointDefinition): string {
  return `${endpoint.method.toUpperCase()} ${endpoint.path}`;
}

export function endpointsForGroup(group: ApiGroup): EndpointDefinition[] {
  return ENDPOINTS.filter((endpoint) => endpoint.group === group);
}

export const WS_PATH = '/api/v1/stream';
