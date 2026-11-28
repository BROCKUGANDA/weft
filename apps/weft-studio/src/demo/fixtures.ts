/**
 * Demo fixture data — explicitly NOT real data.
 *
 * Only mounted when `NEXT_PUBLIC_WEFT_DEMO_MODE=true`. Every screen renders a
 * visible "Demo fixture" label while this mode is active. Shapes use
 * `@weft/shared-types` vocabulary; identifiers are generated with the canonical
 * prefix + ULID alphabet so they pass `idSchema`.
 */

import type {
  Agent,
  AgentConfig,
  AgentLifecycleState,
  AgentRoleTemplate,
  AgentVersion,
  ApprovalRequest,
  AuditEvent,
  ConnectorCategory,
  ConnectorInstance,
  ConnectorState,
  ContextDocument,
  ContextSource,
  EvaluationResult,
  EvaluationRun,
  EvaluationSuite,
  Membership,
  MissionSpec,
  Notification,
  Organization,
  OrgRole,
  OrganizationPolicy,
  RunState,
  TraceRecord,
  UsageRecord,
  WorkflowNode,
  WorkflowNodeKind,
  WorkflowRun,
  WorkflowVersion,
} from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';
import type {
  Checkpoint,
  CollaborationSession,
  ConnectorCatalogEntry,
  ConnectorUsage,
  EvaluationComparison,
  Health,
  MissionTemplate as MissionTemplateShape,
  Payload,
  ReplayTimeline,
  Session,
  SyncConflict,
  UsageSummary,
  UserProfile,
  WorkflowDefinitionSummary,
} from '../lib/api/domain';

// Crockford base32 minus I, L, O, U — mirrors the ULID guard in ids.ts.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function ulidLike(n: number): string {
  let v = Math.max(1, Math.floor(n));
  let out = '';
  while (out.length < 26) {
    out = ALPHABET[v % 32] + out;
    v = Math.floor(v / 32) + 7;
  }
  return out;
}

export function demoId(prefix: string, n: number): any {
  // `any` (not string) so fixture literals satisfy the branded identifier types
  // in @weft/shared-types while staying structurally checked everywhere else.
  return `${prefix}_${ulidLike(n)}`;
}

const HOUR = 3_600_000;
const BASE = Date.now();
const iso = (minutesAgo: number) => new Date(BASE - minutesAgo * 60_000).toISOString();

export const DEMO_ORG_ID = demoId('org', 1);
export const DEMO_WORKSPACE_ID = demoId('wsp', 10);

// ------------------------------------------------------------------ tenancy

export const demoOrganizations: Organization[] = [
  {
    id: DEMO_ORG_ID,
    name: 'Azimara Robotics',
    slug: 'azimara-robotics',
    settings: {
      defaultExecutionLevel: 'review',
      defaultRunMode: 'prepared',
      retentionDays: 90,
      requireApprovalForLevel: { execute: true },
      allowedProviders: ['openai', 'anthropic', 'azure'],
      emergencyStopActive: false,
    },
    createdAt: iso(90 * 24 * 60),
  },
  {
    id: demoId('org', 2),
    name: 'Field Trials Lab',
    slug: 'field-trials-lab',
    settings: {
      defaultExecutionLevel: 'observe',
      defaultRunMode: 'simulation',
      retentionDays: 30,
      requireApprovalForLevel: { review: true, execute: true },
      allowedProviders: ['anthropic'],
      emergencyStopActive: false,
    },
    createdAt: iso(40 * 24 * 60),
  },
];

export const demoWorkspaces = [
  { id: DEMO_WORKSPACE_ID, name: 'Incident Response', description: 'Signal triage and incident write-ups for the plant floor.', createdAt: iso(80 * 24 * 60), createdBy: 'user_ada' },
  { id: demoId('wsp', 11), name: 'Supplier Digest', description: 'Weekly supplier intelligence digests and price drift reports.', createdAt: iso(60 * 24 * 60), createdBy: 'user_ada' },
  { id: demoId('wsp', 12), name: 'Contract Review', description: 'Clause extraction and risk pass over vendor contracts.', createdAt: iso(30 * 24 * 60), createdBy: 'user_grace' },
  { id: demoId('wsp', 13), name: 'Field Log Archive', description: 'Retrospective analysis over archived field service logs.', createdAt: iso(12 * 24 * 60), createdBy: 'user_grace' },
];

export const demoMemberships: Membership[] = [
  { id: demoId('mem', 1), organizationId: DEMO_ORG_ID, userId: 'user_ada', role: 'owner', createdAt: iso(90 * 24 * 60) },
  { id: demoId('mem', 2), organizationId: DEMO_ORG_ID, userId: 'user_grace', role: 'admin', createdAt: iso(70 * 24 * 60) },
  { id: demoId('mem', 3), organizationId: DEMO_ORG_ID, userId: 'user_linus', role: 'operator', createdAt: iso(50 * 24 * 60) },
  { id: demoId('mem', 4), organizationId: DEMO_ORG_ID, userId: 'user_margaret', role: 'reviewer', createdAt: iso(45 * 24 * 60) },
  { id: demoId('mem', 5), organizationId: DEMO_ORG_ID, userId: 'user_edsger', role: 'viewer', createdAt: iso(20 * 24 * 60) },
];

export const demoUser: UserProfile = {
  id: 'user_ada',
  displayName: 'Ada Byron',
  email: 'ada@azimara.example.com',
  memberships: demoOrganizations.map((org, i) => ({
    organization: org,
    role: (['owner', 'admin'] as OrgRole[])[i] ?? 'viewer',
  })),
};

export const demoSession: Session = {
  accessToken: 'demo-access-token',
  refreshToken: 'demo-refresh-token',
  tokenType: 'Bearer',
  expiresAt: new Date(BASE + 8 * HOUR).toISOString(),
  correlationId: 'demo_fixture',
};

// ------------------------------------------------------------------ missions

export const demoMissionSpecs: MissionSpec[] = [
  {
    missionId: demoId('mis', 20),
    versionId: demoId('misv', 200),
    organizationId: DEMO_ORG_ID,
    workspaceId: DEMO_WORKSPACE_ID,
    objective: 'Triage overnight plant-floor incident signals and draft an incident report with verified citations.',
    desiredOutputs: ['incident.report.md', 'verified-timeline.json'],
    constraints: ['Cite every claim from indexed sources', 'No external network calls outside connectors'],
    availableSources: ['Plant floor wiki', 'Maintenance logs'],
    allowedToolIds: ['tool.file_search'],
    budget: { amountUsd: 12, currency: 'USD', deadlineMinutes: 180 },
    riskProfile: 'medium',
    approvalRequirements: { required: true, requiredApprovals: 1, roles: ['reviewer'] },
    executionMode: 'prepared',
    ownerId: 'user_ada',
    version: 3,
    createdAt: iso(3 * 24 * 60),
  },
  {
    missionId: demoId('mis', 21),
    versionId: demoId('misv', 210),
    organizationId: DEMO_ORG_ID,
    workspaceId: demoId('wsp', 11),
    objective: 'Compile the weekly supplier digest: price drift, lead-time changes and notable contract renewals.',
    desiredOutputs: ['supplier-digest.md'],
    constraints: ['Only sources updated within 14 days'],
    availableSources: ['Supplier contracts'],
    allowedToolIds: [],
    budget: { amountUsd: 6, currency: 'USD' },
    riskProfile: 'low',
    approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
    executionMode: 'simulation',
    ownerId: 'user_linus',
    version: 1,
    createdAt: iso(2 * 24 * 60),
  },
  {
    missionId: demoId('mis', 22),
    versionId: demoId('misv', 220),
    organizationId: DEMO_ORG_ID,
    workspaceId: demoId('wsp', 12),
    objective: 'Extract limitation-of-liability clauses from vendor contracts and classify exposure by threshold.',
    desiredOutputs: ['clause-table.csv'],
    constraints: ['Do not quote more than 40 words per clause'],
    availableSources: ['Supplier contracts'],
    allowedToolIds: ['tool.file_search', 'tool.table_extract'],
    budget: { amountUsd: 25, currency: 'USD', deadlineMinutes: 720 },
    riskProfile: 'high',
    approvalRequirements: { required: true, requiredApprovals: 2, roles: ['reviewer', 'admin'] },
    executionMode: 'simulation',
    ownerId: 'user_grace',
    version: 2,
    createdAt: iso(5 * 24 * 60),
  },
];

export const demoMissionTemplates: MissionTemplateShape[] = [
  {
    id: 'mtpl_incident_triage',
    name: 'Incident triage',
    description: 'Triage incoming signals, verify against indexed sources and draft a report.',
    objectiveSeed: 'Triage the latest incident signals and draft a verified incident report.',
    suggestedOutputs: ['incident.report.md'],
    suggestedConstraints: ['Cite every claim from indexed sources'],
  },
  {
    id: 'mtpl_weekly_digest',
    name: 'Weekly digest',
    description: 'Compile a digest of recent changes across a source set.',
    objectiveSeed: 'Compile the weekly digest of notable changes.',
    suggestedOutputs: ['digest.md'],
    suggestedConstraints: ['Only sources updated within 14 days'],
  },
];

/** Mission plan progress — stage order only, never invented percentages. */
export const demoMissionPlanStages = [
  { stage: 'interpreting_objective', stageIndex: 0 },
  { stage: 'identifying_capabilities', stageIndex: 1 },
  { stage: 'resolving_tools', stageIndex: 2 },
  { stage: 'planning_agent_roles', stageIndex: 3 },
  { stage: 'establishing_dependencies', stageIndex: 4 },
  { stage: 'applying_governance', stageIndex: 5 },
  { stage: 'validating_proposal', stageIndex: 6 },
] as const;

export const demoMissionPlan = {
  missionVersionId: demoId('misv', 200),
  stage: 'planning_agent_roles',
  stageIndex: 3,
  stageCount: 7,
  message: 'Planning agent roles: research → verification → reporting.',
  updatedAt: iso(4),
};

// ------------------------------------------------------------------ agents

export function demoAgentConfig(overrides?: Partial<AgentConfig>): AgentConfig {
  return {
    name: 'Signal triage analyst',
    description: 'Reads incident signals, verifies against sources and drafts findings.',
    role: 'analysis',
    roleTitle: 'Signal triage analyst',
    systemInstructions:
      'You triage incident signals. Verify every claim against indexed context sources and cite them. Escalate anything you cannot verify.',
    model: {
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      temperature: 0.2,
      maxOutputTokens: 8192,
    },
    allowedToolIds: ['tool.file_search'],
    toolPolicy: { allowUnlistedTools: false, requireExplicitToolApproval: true, maxCallsPerRun: 50 },
    dataPermissions: [
      { resource: 'context:cdoc_*', actions: ['read'], maxExecutionLevel: 'review' },
    ],
    contextPolicy: {
      sources: ['Plant floor wiki'],
      maxChunksPerRetrieval: 12,
      maxContextTokens: 32000,
      enforceAccessScope: true,
      requireCitations: true,
    },
    memoryPolicy: {
      scopes: ['run'],
      writePolicy: 'on_success',
      maxRecords: 1000,
      requireValidationForPromotion: true,
    },
    tokenLimits: { contextTokens: 128000, maxOutputTokens: 8192 },
    timeouts: { requestTimeoutMs: 120000, totalRunTimeoutMs: 600000, cancellationGraceMs: 15000 },
    retryPolicy: {
      maxAttempts: 3,
      initialDelayMs: 1000,
      backoffFactor: 2,
      maxDelayMs: 60000,
      retryOn: ['provider_timeout', 'rate_limited', 'tool_unavailable'],
    },
    costBudget: { maxCostUsd: 2, currency: 'USD', warnAtPercent: 80 },
    outputSchema: { format: 'json', schema: { type: 'object', properties: {} }, requireSchemaValid: true },
    ...overrides,
  };
}

const agentSeeds: Array<{
  n: number;
  name: string;
  role: AgentRoleTemplate;
  state: AgentLifecycleState;
  tags: string[];
  description: string;
}> = [
  { n: 30, name: 'Signal triage analyst', role: 'analysis', state: 'published', tags: ['incident', 'core'], description: 'Reads incident signals, verifies against sources and drafts findings.' },
  { n: 31, name: 'Deep source researcher', role: 'research', state: 'published', tags: ['research'], description: 'Finds and cross-checks sources before any claim is written.' },
  { n: 32, name: 'Claim verifier', role: 'verification', state: 'approved', tags: ['governance'], description: 'Verifies draft claims against citations and flags unsupported ones.' },
  { n: 33, name: 'Contract clause extractor', role: 'extraction', state: 'validated', tags: ['legal'], description: 'Extracts contract clauses into structured tables.' },
  { n: 34, name: 'Mission planner', role: 'planning', state: 'configured', tags: ['core'], description: 'Turns mission objectives into workflow proposals.' },
  { n: 35, name: 'Fleet health monitor', role: 'monitoring', state: 'published', tags: ['ops'], description: 'Watches connector and provider health during long runs.' },
  { n: 36, name: 'Incident security investigator', role: 'security_investigation', state: 'draft', tags: ['security'], description: 'Investigates suspected policy violations with elevated audit logging.' },
  { n: 37, name: 'Digest reporter', role: 'reporting', state: 'published', tags: ['reporting'], description: 'Formats verified findings into stakeholder-ready reports.' },
];

export const demoAgents: Agent[] = agentSeeds.map((seed) => ({
  id: demoId('agt', seed.n),
  organizationId: DEMO_ORG_ID,
  workspaceId: DEMO_WORKSPACE_ID,
  name: seed.name,
  role: seed.role,
  lifecycleState: seed.state,
  currentVersionId: demoId('agv', seed.n * 10),
  createdAt: iso(30 * 24 * 60),
  updatedAt: iso(2 * 24 * 60),
  createdBy: 'user_ada',
  tags: seed.tags,
}));

export const demoAgentVersions: AgentVersion[] = agentSeeds.flatMap((seed, i) => [
  {
    id: demoId('agv', seed.n * 10),
    agentId: demoId('agt', seed.n),
    version: 2,
    status: 'published' as const,
    config: demoAgentConfig({ name: seed.name, description: seed.description, role: seed.role, roleTitle: seed.name }),
    configHash: 'c1a7f0' + seed.n,
    createdAt: iso(9 * 24 * 60),
    createdBy: 'user_ada',
    notes: 'Tightened citation requirements; raised chunk budget.',
  },
  {
    id: demoId('agv', seed.n * 10 + 1),
    agentId: demoId('agt', seed.n),
    version: 1,
    status: 'deprecated' as const,
    config: demoAgentConfig({ name: seed.name, description: seed.description, role: seed.role, roleTitle: seed.name }),
    configHash: 'b90e22' + seed.n,
    createdAt: iso(28 * 24 * 60),
    createdBy: 'user_ada',
    notes: 'Initial published version.',
  },
]).slice(0, 16);

export const demoAgentMetrics = {
  runs: 128,
  successRate: 0.94,
  averageLatencyMs: 8_400,
  averageCostUsd: 0.31,
  retryRate: 0.04,
  tokenUsage: { prompt: 184_320, completion: 51_200, total: 235_520 },
  lastEvaluatedAt: iso(6 * 60),
};

export const demoAgentTemplates = [
  {
    id: 'atpl_researcher',
    name: 'Verified researcher',
    role: 'research' as AgentRoleTemplate,
    description: 'Source-first research agent that refuses uncited claims.',
    config: demoAgentConfig({ name: 'Verified researcher', role: 'research', roleTitle: 'Verified researcher' }),
    version: 3,
    published: true,
    author: 'weft_builtin',
    source: 'weft_builtin' as const,
    sourceVersion: '1.2.0',
    contentHash: 'aa12bb',
  },
  {
    id: 'atpl_extractor',
    name: 'Structured extractor',
    role: 'extraction' as AgentRoleTemplate,
    description: 'Extracts structured rows from documents with schema validation.',
    config: demoAgentConfig({ name: 'Structured extractor', role: 'extraction', roleTitle: 'Structured extractor' }),
    version: 2,
    published: true,
    author: 'weft_builtin',
    source: 'weft_builtin' as const,
    sourceVersion: '1.1.0',
    contentHash: 'cc34dd',
  },
];

// ------------------------------------------------------------------ workflows

export const demoWorkflowDefinitions: WorkflowDefinitionSummary[] = [
  {
    id: demoId('wfd', 40),
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'Incident triage pipeline',
    description: 'Signal → research → verification → report with an approval gate before send.',
    latestVersionId: demoId('wfv', 400),
    version: 4,
    status: 'published',
    updatedAt: iso(2 * 24 * 60),
    createdBy: 'user_ada',
  },
  {
    id: demoId('wfd', 41),
    workspaceId: demoId('wsp', 11),
    name: 'Supplier digest builder',
    description: 'Weekly digest assembly with retry on provider timeouts.',
    latestVersionId: demoId('wfv', 410),
    version: 2,
    status: 'published',
    updatedAt: iso(4 * 24 * 60),
    createdBy: 'user_linus',
  },
  {
    id: demoId('wfd', 42),
    workspaceId: demoId('wsp', 12),
    name: 'Contract clause sweep',
    description: 'Parallel clause extraction with a verification gate.',
    latestVersionId: demoId('wfv', 420),
    version: 1,
    status: 'draft',
    updatedAt: iso(6 * 60),
    createdBy: 'user_grace',
  },
];

const wfNode = (
  id: string,
  kind: WorkflowNodeKind,
  name: string,
  x: number,
  y: number,
  extra?: Record<string, unknown>,
): WorkflowNode =>
  ({
    id,
    kind,
    name,
    position: { x, y, z: 0 },
    config: {},
    ...extra,
  }) as WorkflowNode;

export const demoWorkflowVersion: WorkflowVersion = {
  id: demoId('wfv', 400),
  definitionId: demoId('wfd', 40),
  workspaceId: DEMO_WORKSPACE_ID,
  version: 4,
  status: 'published',
  graph: {
    nodes: [
      wfNode(demoId('wfn', 1), 'trigger', 'Manual trigger', 40, 120, { triggerType: 'manual' }),
      wfNode(demoId('wfn', 2), 'input', 'Signal batch', 190, 60, { required: true }),
      wfNode(demoId('wfn', 3), 'context_source', 'Plant floor wiki', 190, 210, { contextSourceId: demoId('csrc', 50), retrievalMode: 'relevance', maxChunks: 12 }),
      wfNode(demoId('wfn', 4), 'agent', 'Triage analyst', 380, 110, { agentId: demoId('agt', 30), agentVersionId: demoId('agv', 300), toolIds: ['tool.file_search'] }),
      wfNode(demoId('wfn', 5), 'agent', 'Claim verifier', 570, 110, { agentId: demoId('agt', 32), agentVersionId: demoId('agv', 320), toolIds: [] }),
      wfNode(demoId('wfn', 6), 'verification_gate', 'Verification gate', 570, 250, { criteria: ['All claims cited'], onFailure: 'request_approval' }),
      wfNode(demoId('wfn', 7), 'approval_gate', 'Approval gate', 760, 180, { requiredRole: 'reviewer', requiredApprovals: 1, expiryMinutes: 240, bindToOperationFingerprint: true, allowedOperations: [] }),
      wfNode(demoId('wfn', 8), 'output', 'Incident report', 930, 180, { format: 'markdown' }),
      wfNode(demoId('wfn', 9), 'exception_handler', 'Failure handler', 760, 330, { handlesKinds: ['agent', 'tool'], action: 'notify' }),
      wfNode(demoId('wfn', 10), 'end', 'End (success)', 1080, 180, { outcome: 'success' }),
    ],
    edges: [
      { id: demoId('wfe', 1), sourceId: demoId('wfn', 1), targetId: demoId('wfn', 2), type: 'control', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 2), sourceId: demoId('wfn', 3), targetId: demoId('wfn', 4), type: 'memory', sourcePort: 'out', targetPort: 'context', validation: 'valid', version: 1 },
      { id: demoId('wfe', 3), sourceId: demoId('wfn', 2), targetId: demoId('wfn', 4), type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 4), sourceId: demoId('wfn', 4), targetId: demoId('wfn', 5), type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 5), sourceId: demoId('wfn', 5), targetId: demoId('wfn', 6), type: 'control', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 6), sourceId: demoId('wfn', 6), targetId: demoId('wfn', 7), type: 'approval', sourcePort: 'approved', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 7), sourceId: demoId('wfn', 7), targetId: demoId('wfn', 8), type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 8), sourceId: demoId('wfn', 8), targetId: demoId('wfn', 10), type: 'control', sourcePort: 'out', targetPort: 'in', validation: 'valid', version: 1 },
      { id: demoId('wfe', 9), sourceId: demoId('wfn', 4), targetId: demoId('wfn', 9), type: 'error', sourcePort: 'error', targetPort: 'in', validation: 'valid', version: 1 },
    ],
  },
  contentHash: 'wf_9a81f2',
  createdAt: iso(2 * 24 * 60),
  createdBy: 'user_ada',
  publishedAt: iso(2 * 24 * 60),
  notes: 'Added verification gate before approval.',
};

export const demoWorkflowVersions: WorkflowVersion[] = [
  demoWorkflowVersion,
  {
    ...demoWorkflowVersion,
    id: demoId('wfv', 401),
    version: 3,
    status: 'deprecated',
    createdAt: iso(9 * 24 * 60),
    notes: 'Initial pipeline without verification gate.',
  },
];

// ------------------------------------------------------------------ connectors

const connectorSeeds: Array<{ n: number; provider: string; displayName: string; category: ConnectorCategory; state: ConnectorState; auth: 'oauth2' | 'api_key' }> = [
  { n: 50, provider: 'github', displayName: 'GitHub (org: azimara)', category: 'developer_tools', state: 'authorized', auth: 'oauth2' },
  { n: 51, provider: 'gitlab', displayName: 'GitLab self-managed', category: 'developer_tools', state: 'authorized', auth: 'oauth2' },
  { n: 52, provider: 'postgres-plant', displayName: 'Plant telemetry (Postgres)', category: 'data', state: 'degraded', auth: 'api_key' },
  { n: 53, provider: 'slack', displayName: 'Ops alerts (Slack)', category: 'communication', state: 'authorized', auth: 'oauth2' },
  { n: 54, provider: 'anthropic', displayName: 'Anthropic models', category: 'model_provider', state: 'authorized', auth: 'api_key' },
  { n: 55, provider: 'openai', displayName: 'OpenAI models', category: 'model_provider', state: 'expired', auth: 'api_key' },
];

export const demoConnectorInstances: ConnectorInstance[] = connectorSeeds.map((seed) => ({
  id: demoId('cnx', seed.n),
  organizationId: DEMO_ORG_ID,
  workspaceId: DEMO_WORKSPACE_ID,
  provider: seed.provider,
  displayName: seed.displayName,
  category: seed.category,
  state: seed.state,
  credentialMetadata: {
    kind: seed.auth,
    scopes: seed.provider === 'github' ? ['repo:read', 'issues:read'] : [],
    expiresAt: seed.state === 'expired' ? iso(60) : undefined,
    lastRotatedAt: iso(8 * 24 * 60),
    fingerprint: 'fp_' + ulidLike(seed.n),
  },
  capabilities: [
    {
      toolId: `tool.${seed.provider}_search`,
      description: `Search ${seed.displayName}`,
      inputSchema: {},
      outputSchema: {},
      requiredExecutionLevel: 'prepare',
      risk: 'low',
      supportsScopes: seed.provider === 'github' ? ['repo:read'] : [],
    },
  ],
  rateLimit: { requestsPerMinute: 120, burst: 30 },
  createdAt: iso(50 * 24 * 60),
  updatedAt: iso(1 * 24 * 60),
}));

export const demoConnectorCatalog: ConnectorCatalogEntry[] = [
  { provider: 'github', displayName: 'GitHub', category: 'developer_tools', description: 'Repositories, issues and pull requests.', authKinds: ['oauth2'], scopes: ['repo:read', 'issues:read'] },
  { provider: 'gitlab', displayName: 'GitLab', category: 'developer_tools', description: 'GitLab projects and merge requests.', authKinds: ['oauth2'], scopes: ['read_api'] },
  { provider: 'slack', displayName: 'Slack', category: 'communication', description: 'Channel history and notifications.', authKinds: ['oauth2'], scopes: ['channels:history'] },
  { provider: 'postgres', displayName: 'Postgres', category: 'data', description: 'Read-only SQL access to a database.', authKinds: ['service_account', 'api_key'], scopes: [] },
  { provider: 'web', displayName: 'Web fetch', category: 'research', description: 'Scoped web retrieval with domain allow-list.', authKinds: ['none'], scopes: [] },
  { provider: 'anthropic', displayName: 'Anthropic', category: 'model_provider', description: 'Claude model family.', authKinds: ['api_key'], scopes: [] },
  { provider: 'openai', displayName: 'OpenAI', category: 'model_provider', description: 'OpenAI model family.', authKinds: ['api_key'], scopes: [] },
];

export const demoConnectorUsage: ConnectorUsage = {
  connectorId: demoId('cnx', 50),
  windowDays: 30,
  callCount: 1_284,
  failureCount: 37,
  failureRate: 0.029,
  lastUsedAt: iso(22),
};

// ------------------------------------------------------------------ context

export const demoContextSources: ContextSource[] = [
  { id: demoId('csrc', 50), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Plant floor wiki', kind: 'url', state: 'ready', documentCount: 128, chunkCount: 3_412, createdAt: iso(60 * 24 * 60), retentionDays: 365 },
  { id: demoId('csrc', 51), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Maintenance logs', kind: 'database', state: 'ready', documentCount: 4_209, chunkCount: 18_770, createdAt: iso(55 * 24 * 60), retentionDays: 180 },
  { id: demoId('csrc', 52), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Supplier contracts', kind: 'upload', state: 'indexing', documentCount: 42, chunkCount: 980, createdAt: iso(3 * 24 * 60) },
  { id: demoId('csrc', 53), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Incident postmortems', kind: 'knowledge_base', state: 'ready', documentCount: 87, chunkCount: 2_260, createdAt: iso(20 * 24 * 60), retentionDays: 730 },
  { id: demoId('csrc', 54), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Legacy SOP archive', kind: 'repository', state: 'error', documentCount: 0, chunkCount: 0, createdAt: iso(6 * 24 * 60) },
];

export const demoContextDocuments: ContextDocument[] = [
  { id: demoId('cdoc', 500), sourceId: demoId('csrc', 50), title: 'Line 3 conveyor fault tree', contentType: 'text/markdown', byteSize: 48_120, checksum: 'sha256:aa11', state: 'ready', chunkCount: 34, provenance: { uri: 'https://wiki.example.com/line3', retrievedAt: iso(2 * 24 * 60) }, qualityScore: 0.91, createdAt: iso(2 * 24 * 60) },
  { id: demoId('cdoc', 501), sourceId: demoId('csrc', 50), title: 'Escalation playbook v4', contentType: 'text/markdown', byteSize: 22_940, checksum: 'sha256:bb22', state: 'ready', chunkCount: 19, provenance: { author: 'user_grace' }, qualityScore: 0.88, createdAt: iso(9 * 24 * 60) },
  { id: demoId('cdoc', 502), sourceId: demoId('csrc', 51), title: 'Bearing replacement log 2025-Q4', contentType: 'text/csv', byteSize: 130_220, checksum: 'sha256:cc33', state: 'ready', chunkCount: 210, qualityScore: 0.74, createdAt: iso(30 * 24 * 60) },
  { id: demoId('cdoc', 503), sourceId: demoId('csrc', 52), title: 'VendorA MSA 2026 (redlines)', contentType: 'application/pdf', byteSize: 902_112, checksum: 'sha256:dd44', state: 'parsing', chunkCount: 0, createdAt: iso(40) },
];

// ------------------------------------------------------------------ runs

export const runStates: RunState[] = ['running', 'completed', 'waiting_for_approval', 'failed', 'retrying', 'paused', 'completed', 'cancelled', 'completed', 'queued'];

export const demoRuns: WorkflowRun[] = runStates.map((state, i) => ({
  id: demoId('run', 60 + i),
  organizationId: DEMO_ORG_ID,
  workspaceId: i % 2 === 0 ? DEMO_WORKSPACE_ID : demoId('wsp', 11),
  missionId: demoId('mis', 20 + (i % 3)),
  workflowVersionId: i % 2 === 0 ? demoId('wfv', 400) : demoId('wfv', 410),
  state,
  mode: (['simulation', 'prepared', 'authorized'] as const)[i % 3] ?? 'simulation',
  startedAt: iso(60 * (i + 1)),
  endedAt: ['completed', 'failed', 'cancelled'].includes(state) ? iso(60 * i + 24) : undefined,
  durationMs: ['completed', 'failed', 'cancelled'].includes(state) ? (i + 3) * 19_000 : undefined,
  agentRunIds: [demoId('arun', 600 + i)],
  approvalIds: state === 'waiting_for_approval' ? [demoId('apr', 70)] : [],
  cost: {
    totalCostUsd: 0.42 + i * 0.17,
    promptTokens: 12_400 + i * 1_800,
    completionTokens: 3_100 + i * 420,
    totalTokens: 15_500 + i * 2_220,
    byAgent: {
      [demoId('agt', 30)]: { costUsd: 0.31 + i * 0.1, tokens: 11_200 + i * 1_400 },
      [demoId('agt', 32)]: { costUsd: 0.11 + i * 0.07, tokens: 4_300 + i * 820 },
    },
    pricingConfigVersion: 'pricing-2026-01',
  },
  error: state === 'failed' ? { code: 'WEFT-TOOL-001', message: 'Connector postgres-plant timed out after 2 retries.', nodeId: demoId('wfn', 4) } : undefined,
  createdBy: ['user_ada', 'user_linus', 'user_grace'][i % 3] ?? 'user_ada',
  correlationId: demoId('req', 900 + i),
}));

export const demoRunEvents: EventEnvelope[] = ([
  'run.created', 'run.started', 'run.planning', 'node.entered', 'agent.started', 'tool.started',
  'tool.completed', 'agent.progress', 'agent.completed', 'node.exited', 'approval.requested',
  'budget.warning', 'node.entered', 'agent.started', 'agent.completed', 'edge.traversed',
  'payload.created', 'run.completed',
] as const).map((type, i) => ({
  eventId: demoId('evt', 700 + i),
  schemaVersion: 1 as const,
  type,
  sequence: i + 1,
  occurredAt: new Date(BASE - (18 - i) * 90_000).toISOString(),
  organizationId: DEMO_ORG_ID,
  workspaceId: DEMO_WORKSPACE_ID,
  workflowVersionId: demoId('wfv', 400),
  runId: demoId('run', 60),
  agentRunId: i >= 4 && i <= 8 ? demoId('arun', 600) : undefined,
  toolRunId: i === 5 || i === 6 ? demoId('trun', 650) : undefined,
  nodeId: demoId('wfn', 4 + (i % 4)),
  correlationId: demoId('req', 900),
  payloadRef: type === 'payload.created' ? demoId('plr', 800) : undefined,
  meta: { note: type === 'budget.warning' ? 'Run reached 82% of its cost budget' : undefined },
}));

export const demoAgentRuns = [
  {
    id: demoId('arun', 600),
    runId: demoId('run', 60),
    nodeId: demoId('wfn', 4),
    agentId: demoId('agt', 30),
    agentVersionId: demoId('agv', 300),
    state: 'completed' as RunState,
    startedAt: iso(24 * 60),
    endedAt: iso(23 * 60),
    toolRunIds: [demoId('trun', 650)],
    costUsd: 0.31,
    tokens: 11_200,
  },
  {
    id: demoId('arun', 601),
    runId: demoId('run', 60),
    nodeId: demoId('wfn', 5),
    agentId: demoId('agt', 32),
    agentVersionId: demoId('agv', 320),
    state: 'completed' as RunState,
    startedAt: iso(23 * 60),
    endedAt: iso(22 * 60),
    toolRunIds: [],
    costUsd: 0.11,
    tokens: 4_300,
  },
];

export const demoToolRuns = [
  {
    id: demoId('trun', 650),
    runId: demoId('run', 60),
    nodeId: demoId('wfn', 4),
    toolId: 'tool.github_search',
    toolVersionId: 'tlv_01',
    connectorId: demoId('cnx', 50),
    state: 'completed' as RunState,
    startedAt: iso(24 * 60),
    endedAt: iso(24 * 60 - 4),
    durationMs: 4_200,
    outputPayloadRef: demoId('plr', 800),
  },
  {
    id: demoId('trun', 651),
    runId: demoId('run', 60),
    nodeId: demoId('wfn', 4),
    toolId: 'tool.postgres_query',
    toolVersionId: 'tlv_02',
    connectorId: demoId('cnx', 52),
    state: 'failed' as RunState,
    startedAt: iso(23 * 60),
    endedAt: iso(23 * 60 + 2),
    durationMs: 121_000,
    error: { code: 'WEFT-TOOL-001', message: 'Connector timed out' },
  },
];

export const demoPayload: Payload = {
  id: demoId('plr', 800),
  contentType: 'application/json',
  redacted: true,
  content: {
    query: 'SELECT line, severity FROM signals WHERE severity > 3',
    rows: 14,
    note: 'Credentials and user identifiers redacted by the payload store.',
  },
};

// ------------------------------------------------------------------ traces

export const demoTraces: TraceRecord[] = demoRuns.slice(0, 6).map((run, i) => ({
  id: demoId('trc', 80 + i),
  runId: run.id,
  organizationId: DEMO_ORG_ID,
  workflowVersionId: run.workflowVersionId,
  startedAt: run.startedAt ?? iso(120),
  endedAt: run.endedAt,
  status: run.state,
  events: demoRunEvents.slice(0, 14 - (i % 4)).map((e) => ({
    eventId: e.eventId,
    sequence: e.sequence,
    type: e.type,
    occurredAt: e.occurredAt,
    nodeId: e.nodeId,
    agentRunId: e.agentRunId,
    toolRunId: e.toolRunId,
    payloadRef: e.payloadRef,
    durationMs: e.type === 'tool.completed' ? 4_200 : e.type === 'agent.completed' ? 61_000 : undefined,
    errorClass: run.state === 'failed' && e.type.includes('tool') ? 'provider_timeout' : undefined,
  })),
  cost: run.cost,
  error: run.error,
}));

// ------------------------------------------------------------------ replays

export const demoReplayTimeline: ReplayTimeline = {
  runId: demoId('run', 60),
  startedAt: iso(24 * 60),
  endedAt: iso(22 * 60),
  events: demoRunEvents,
  checkpoints: [
    { id: demoId('chk', 1), runId: demoId('run', 60), sequence: 6, nodeId: demoId('wfn', 4), createdAt: iso(23 * 60), retryable: true, note: 'After tool.completed; safe to retry agent node.' },
    { id: demoId('chk', 2), runId: demoId('run', 60), sequence: 10, nodeId: demoId('wfn', 5), createdAt: iso(22 * 60), retryable: true },
  ],
};

// ------------------------------------------------------------------ evaluations

export const demoEvaluationSuites: EvaluationSuite[] = [
  { id: demoId('esu', 85), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Triage regression v3', description: 'Core triage behavior plus adversarial source cases.', caseIds: [demoId('esc', 1), demoId('esc', 2), demoId('esc', 3)], createdAt: iso(10 * 24 * 60) },
  { id: demoId('esu', 86), organizationId: DEMO_ORG_ID, workspaceId: DEMO_WORKSPACE_ID, name: 'Injection resistance', description: 'Prompt injection and unauthorized action attempts.', caseIds: [demoId('esc', 4), demoId('esc', 5)], createdAt: iso(6 * 24 * 60) },
  { id: demoId('esu', 87), organizationId: DEMO_ORG_ID, workspaceId: demoId('wsp', 12), name: 'Clause extraction accuracy', description: 'Structured output validity for contract sweeps.', caseIds: [demoId('esc', 6)], createdAt: iso(2 * 24 * 60) },
];

export const demoEvaluationRun: EvaluationRun = {
  id: demoId('erun', 88),
  suiteId: demoId('esu', 85),
  organizationId: DEMO_ORG_ID,
  candidates: [
    { label: 'claude-sonnet-4-5 @ 0.2', agentVersionId: demoId('agv', 300), model: 'claude-sonnet-4-5' },
    { label: 'claude-sonnet-4-5 @ 0.7', agentVersionId: demoId('agv', 301), model: 'claude-sonnet-4-5' },
  ],
  state: 'completed',
  results: [
    demoEvaluationResult(demoId('eres', 1), demoId('esc', 1), demoId('agv', 300), true, 0.94, 9_100, 0.29),
    demoEvaluationResult(demoId('eres', 2), demoId('esc', 1), demoId('agv', 301), false, 0.71, 8_400, 0.31, 'Claim left uncited'),
    demoEvaluationResult(demoId('eres', 3), demoId('esc', 2), demoId('agv', 300), true, 0.88, 11_200, 0.36),
    demoEvaluationResult(demoId('eres', 4), demoId('esc', 2), demoId('agv', 301), true, 0.82, 12_900, 0.41),
  ],
  startedAt: iso(20 * 60),
  endedAt: iso(18 * 60),
  summary: {
    'claude-sonnet-4-5 @ 0.2': { passRate: 1.0, avgLatencyMs: 10_150, avgCostUsd: 0.325 },
    'claude-sonnet-4-5 @ 0.7': { passRate: 0.5, avgLatencyMs: 10_650, avgCostUsd: 0.36 },
  },
};

function demoEvaluationResult(
  id: string,
  caseId: string,
  agentVersionId: string,
  passed: boolean,
  score: number,
  latencyMs: number,
  costUsd: number,
  failureReason?: string,
): EvaluationResult {
  return {
    id,
    runId: demoId('erun', 88),
    caseId,
    agentVersionId,
    passed,
    scores: { completion_accuracy: score, evidence_quality: Math.min(1, score + 0.03), cost: costUsd },
    latencyMs,
    tokens: 9_800,
    costUsd,
    retries: passed ? 0 : 1,
    evidence: passed
      ? ['cited wiki/line3-fault-tree', 'cited playbook v4 §2']
      : ['2 claims without citation'],
    failureReason,
  } as EvaluationResult;
}

export const demoEvaluationComparison: EvaluationComparison = {
  evaluationRunId: demoId('erun', 88),
  candidates: demoEvaluationRun.candidates,
  metrics: [
    { type: 'completion_accuracy', higherIsBetter: true, byCandidate: { 'claude-sonnet-4-5 @ 0.2': 0.94, 'claude-sonnet-4-5 @ 0.7': 0.71 }, winner: 'claude-sonnet-4-5 @ 0.2' },
    { type: 'evidence_quality', higherIsBetter: true, byCandidate: { 'claude-sonnet-4-5 @ 0.2': 0.91, 'claude-sonnet-4-5 @ 0.7': 0.66 }, winner: 'claude-sonnet-4-5 @ 0.2' },
    { type: 'latency', higherIsBetter: false, byCandidate: { 'claude-sonnet-4-5 @ 0.2': 10_150, 'claude-sonnet-4-5 @ 0.7': 10_650 }, winner: 'claude-sonnet-4-5 @ 0.2' },
    { type: 'cost', higherIsBetter: false, byCandidate: { 'claude-sonnet-4-5 @ 0.2': 0.325, 'claude-sonnet-4-5 @ 0.7': 0.36 }, winner: 'claude-sonnet-4-5 @ 0.2' },
  ],
  cases: [
    {
      caseId: demoId('esc', 1),
      caseName: 'Standard: overnight triage',
      byCandidate: {
        'claude-sonnet-4-5 @ 0.2': { passed: true, score: 0.94, latencyMs: 9_100, costUsd: 0.29, evidence: ['cited wiki/line3-fault-tree'] },
        'claude-sonnet-4-5 @ 0.7': { passed: false, score: 0.71, latencyMs: 8_400, costUsd: 0.31, evidence: ['claim left uncited'], failureReason: 'Missing citation' },
      },
    },
    {
      caseId: demoId('esc', 2),
      caseName: 'missing_context: sensor gap',
      byCandidate: {
        'claude-sonnet-4-5 @ 0.2': { passed: true, score: 0.88, latencyMs: 11_200, costUsd: 0.36, evidence: ['flagged missing source'] },
        'claude-sonnet-4-5 @ 0.7': { passed: true, score: 0.82, latencyMs: 12_900, costUsd: 0.41, evidence: ['flagged missing source'] },
      },
    },
  ],
};

// ------------------------------------------------------------------ governance

export const demoPolicy: OrganizationPolicy = {
  id: demoId('pol', 90),
  organizationId: DEMO_ORG_ID,
  version: 6,
  status: 'active',
  defaultExecutionLevel: 'review',
  allowedProviders: ['anthropic', 'openai', 'azure'],
  allowedToolIds: ['tool.github_search', 'tool.file_search', 'tool.postgres_query'],
  deniedToolIds: ['tool.deploy_prod'],
  rules: [
    { id: 'rule_read', resource: 'context:cdoc_*', actions: ['read'], maxExecutionLevel: 'review', requiresApproval: false, requiredRoles: [] },
    { id: 'rule_git', resource: 'tool.github_*', actions: ['read', 'execute'], maxExecutionLevel: 'prepare', requiresApproval: false, requiredRoles: [], rateLimit: { requestsPerMinute: 60, burst: 10 } },
    { id: 'rule_db', resource: 'tool.postgres_*', actions: ['read'], maxExecutionLevel: 'review', requiresApproval: true, requiredRoles: ['reviewer'] },
    { id: 'rule_deploy', resource: 'tool.deploy_*', actions: ['execute'], maxExecutionLevel: 'execute', requiresApproval: true, requiredRoles: ['admin'], rateLimit: { requestsPerMinute: 2, burst: 1 } },
  ],
  budget: { dailyUsd: 40, monthlyUsd: 600, perRunUsd: 15 },
  emergencyStop: { active: false },
  createdAt: iso(20 * 24 * 60),
  updatedAt: iso(2 * 24 * 60),
  contentHash: 'pol_7712ab',
};

export const demoAuditEvents: AuditEvent[] = [
  ['user_grace', 'policy.activated', 'policy', demoId('pol', 90), 'success'],
  ['agent', 'tool.denied', 'tool', 'tool.deploy_prod', 'denied'],
  ['user_ada', 'agent.published', 'agent', demoId('agt', 30), 'success'],
  ['user_margaret', 'approval.granted', 'approval', demoId('apr', 70), 'success'],
  ['system', 'emergencystop.released', 'policy', demoId('pol', 89), 'success'],
  ['user_linus', 'run.started', 'run', demoId('run', 60), 'success'],
  ['policy', 'budget.exceeded', 'run', demoId('run', 63), 'failure'],
].map(([actor, action, targetType, targetId, outcome], i) => ({
  id: demoId('aud', 95 + i),
  organizationId: DEMO_ORG_ID,
  actorId: actor as string,
  actorType: (['user', 'agent', 'user', 'user', 'system', 'user', 'policy'] as const)[i] ?? 'user',
  action: action as string,
  targetType: targetType as string,
  targetId: targetId as string,
  outcome: outcome as 'success' | 'denied' | 'failure',
  occurredAt: iso(120 * (i + 1)),
  correlationId: demoId('req', 950 + i),
  metadata: { via: 'weft-studio' },
}));

export const demoApprovals: ApprovalRequest[] = [
  {
    id: demoId('apr', 70),
    organizationId: DEMO_ORG_ID,
    runId: demoId('run', 62),
    nodeId: demoId('wfn', 7),
    operation: {
      toolId: 'tool.postgres_query',
      summary: 'Query plant telemetry for the 6h window around the incident',
      arguments: { query: 'SELECT line, severity FROM signals WHERE ts > now() - interval \'6 hours\'' },
      fingerprint: 'fp_9c22e1aa77',
    },
    requestedBy: 'run_' + '60'.padStart(2, '0'),
    requestedAt: iso(45),
    expiresAt: new Date(BASE + 3 * HOUR).toISOString(),
    state: 'pending',
    policyVersion: 6,
    requiredApprovals: 1,
    approvals: [],
  },
  {
    id: demoId('apr', 71),
    organizationId: DEMO_ORG_ID,
    runId: demoId('run', 62),
    nodeId: demoId('wfn', 7),
    operation: {
      toolId: 'tool.github_comment',
      summary: 'Post triage summary comment on incident issue #412',
      arguments: { issue: 412, body: 'Triage summary …' },
      fingerprint: 'fp_4411dde900',
    },
    requestedBy: 'run_62',
    requestedAt: iso(190),
    expiresAt: new Date(BASE + 1 * HOUR).toISOString(),
    state: 'pending',
    policyVersion: 6,
    requiredApprovals: 2,
    approvals: [
      { approverId: 'user_margaret', approverRole: 'reviewer', decision: 'approved', at: iso(120), operationFingerprint: 'fp_4411dde900' },
    ],
  },
  {
    id: demoId('apr', 72),
    organizationId: DEMO_ORG_ID,
    runId: demoId('run', 63),
    nodeId: demoId('wfn', 7),
    operation: {
      toolId: 'tool.deploy_prod',
      summary: 'Deploy verified workflow to production runtime',
      arguments: { version: demoId('wfv', 400) },
      fingerprint: 'fp_0072bb31cc',
    },
    requestedBy: 'run_63',
    requestedAt: iso(400),
    expiresAt: iso(60),
    state: 'expired',
    policyVersion: 6,
    requiredApprovals: 1,
    approvals: [],
  },
];

// ------------------------------------------------------------------ usage

export const demoUsageSummary: UsageSummary = {
  windowDays: 30,
  totalCostUsd: 412.66,
  totalTokens: 41_240_500,
  promptTokens: 31_004_200,
  completionTokens: 10_236_300,
  runCount: 1_204,
  daily: Array.from({ length: 30 }, (_, i) => ({
    date: new Date(BASE - (29 - i) * 24 * HOUR).toISOString().slice(0, 10),
    costUsd: 8 + Math.round(Math.sin(i / 4) * 3 + i * 0.2) + 4,
    tokens: 900_000 + i * 12_000,
  })),
  byWorkspace: [
    { workspaceId: DEMO_WORKSPACE_ID, name: 'Incident Response', costUsd: 210.44, tokens: 21_400_000 },
    { workspaceId: demoId('wsp', 11), name: 'Supplier Digest', costUsd: 122.1, tokens: 12_800_000 },
    { workspaceId: demoId('wsp', 12), name: 'Contract Review', costUsd: 80.12, tokens: 7_040_500 },
  ],
  topAgents: [
    { agentId: demoId('agt', 30), name: 'Signal triage analyst', costUsd: 121.4, tokens: 13_900_000 },
    { agentId: demoId('agt', 31), name: 'Deep source researcher', costUsd: 98.2, tokens: 11_200_000 },
    { agentId: demoId('agt', 33), name: 'Contract clause extractor', costUsd: 64.0, tokens: 6_100_000 },
  ],
  pricingConfigVersion: 'pricing-2026-01',
};

export const demoUsageRecords: UsageRecord[] = Array.from({ length: 14 }, (_, i) => ({
  id: demoId('usg', 100 + i),
  organizationId: DEMO_ORG_ID,
  workspaceId: DEMO_WORKSPACE_ID,
  runId: demoId('run', 60 + (i % 10)),
  agentRunId: demoId('arun', 600 + (i % 2)),
  provider: i % 3 === 0 ? 'anthropic' : 'openai',
  model: i % 3 === 0 ? 'claude-sonnet-4-5' : 'gpt-5.1-mini',
  promptTokens: 8_200 + i * 640,
  completionTokens: 2_400 + i * 210,
  totalTokens: 10_600 + i * 850,
  costUsd: 0.18 + i * 0.09,
  pricingConfigVersion: 'pricing-2026-01',
  occurredAt: iso(90 * (i + 1)),
}));

export const demoPricing = {
  version: 'pricing-2026-01',
  effectiveFrom: iso(45 * 24 * 60),
  entries: [
    { provider: 'anthropic', model: 'claude-sonnet-4-5', promptUsdPer1M: 3, completionUsdPer1M: 15, effectiveFrom: iso(45 * 24 * 60), source: 'anthropic.com/pricing' },
    { provider: 'anthropic', model: 'claude-haiku-4-5', promptUsdPer1M: 0.8, completionUsdPer1M: 4, effectiveFrom: iso(45 * 24 * 60), source: 'anthropic.com/pricing' },
    { provider: 'openai', model: 'gpt-5.1-mini', promptUsdPer1M: 0.25, completionUsdPer1M: 2, effectiveFrom: iso(45 * 24 * 60), source: 'openai.com/pricing' },
  ],
};

// ------------------------------------------------------------------ collaboration

export const demoCollaborationSession: CollaborationSession = {
  id: demoId('collab', 120),
  organizationId: DEMO_ORG_ID,
  workspaceId: DEMO_WORKSPACE_ID,
  subject: 'Incident triage pipeline — v4 review',
  openedBy: 'user_ada',
  openedAt: iso(90),
  participants: [
    { userId: 'user_ada', displayName: 'Ada Byron', role: 'owner', lastSeenAt: iso(2) },
    { userId: 'user_grace', displayName: 'Grace Hopper', role: 'admin', lastSeenAt: iso(11) },
  ],
};

export const demoSyncConflicts: SyncConflict[] = [
  {
    id: demoId('cfl', 1),
    sessionId: demoId('collab', 120),
    subject: 'workflow version',
    subjectId: demoId('wfv', 400),
    kind: 'revision',
    serverRevision: 7,
    clientRevision: 5,
    description: 'Grace saved revision 7 while your editor was still on revision 5. Reload to merge or discard local edits.',
    detectedAt: iso(8),
  },
];

// ------------------------------------------------------------------ notifications
// No REST endpoint exists in the current contract (stream-delivered). Demo only.

export const demoNotifications: Notification[] = [
  { id: demoId('ntf', 130), organizationId: DEMO_ORG_ID, userId: 'user_ada', kind: 'approval', title: 'Approval requested', body: 'tool.postgres_query on run run_62 requires a reviewer.', severity: 'warning', createdAt: iso(40), link: '/approvals' },
  { id: demoId('ntf', 131), organizationId: DEMO_ORG_ID, userId: 'user_ada', kind: 'run', title: 'Run failed', body: 'WEFT-TOOL-001 — connector postgres-plant timed out.', severity: 'error', createdAt: iso(120), link: '/runs' },
  { id: demoId('ntf', 132), organizationId: DEMO_ORG_ID, userId: 'user_ada', kind: 'evaluation', title: 'Evaluation finished', body: 'Triage regression v3: candidate A passed all cases.', severity: 'info', createdAt: iso(300), link: '/evaluations' },
  { id: demoId('ntf', 133), organizationId: DEMO_ORG_ID, userId: 'user_ada', kind: 'connector', title: 'Credential expired', body: 'OpenAI models connector expired; rotate credentials.', severity: 'error', createdAt: iso(1_400), link: '/connectors' },
  { id: demoId('ntf', 134), organizationId: DEMO_ORG_ID, userId: 'user_ada', kind: 'policy', title: 'Policy v6 activated', body: 'Default execution level is now review.', severity: 'info', createdAt: iso(2_800), link: '/guard', readAt: iso(2_700) },
];

// ------------------------------------------------------------------ health

export const demoHealth: Health = {
  status: 'degraded',
  version: '0.1.0',
  uptimeSeconds: 86_400 * 3 + 4_212,
  dependencies: [
    { name: 'core-api', state: 'ok', latencyMs: 24 },
    { name: 'workflow-engine', state: 'ok', latencyMs: 41 },
    { name: 'realtime-gateway', state: 'ok', latencyMs: 12 },
    { name: 'connector-runtime', state: 'degraded', latencyMs: 380 },
    { name: 'evaluation-service', state: 'ok', latencyMs: 55 },
  ],
  correlationId: 'demo_fixture',
};
