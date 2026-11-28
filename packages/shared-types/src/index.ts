/**
 * @weft/shared-types — the single source of truth for WEFT domain vocabulary.
 *
 * No service, package or client may invent its own identifier format, API
 * response envelope, enum value or design token. Everything below is canonical.
 */

export * from './ids.js';
export * from './workflow.js';
export * from './agents.js';

import type {
  AgentVersionId,
  ApprovalId,
  AuditEventId,
  CollaborationSessionId,
  ConnectorInstanceId,
  ContextDocumentId,
  ContextSourceId,
  CorrelationId,
  EvaluationCaseId,
  EvaluationResultId,
  EvaluationRunId,
  EvaluationSuiteId,
  MemoryRecordId,
  MissionId,
  MissionVersionId,
  OrganizationId,
  PayloadReferenceId,
  PolicyId,
  RunMode,
  RunState,
  ToolRunId,
  UsageRecordId,
  WorkflowRunId,
  WorkflowVersionId,
} from './ids.js';

// ---------------------------------------------------------------------------
// Tenancy
// ---------------------------------------------------------------------------

export const ORG_ROLES = ['owner', 'admin', 'operator', 'reviewer', 'viewer'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const ORG_ROLE_RANK: Record<OrgRole, number> = {
  owner: 4,
  admin: 3,
  operator: 2,
  reviewer: 1,
  viewer: 0,
};

export interface Organization {
  id: OrganizationId;
  name: string;
  slug: string;
  settings: {
    defaultExecutionLevel: string;
    defaultRunMode: RunMode;
    retentionDays: number;
    requireApprovalForLevel: Record<string, boolean>;
    allowedProviders: string[];
    emergencyStopActive: boolean;
  };
  createdAt: string;
}

export interface Membership {
  id: string;
  organizationId: OrganizationId;
  userId: string;
  role: OrgRole;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Mission
// ---------------------------------------------------------------------------

export interface MissionSpec {
  missionId: MissionId;
  versionId: MissionVersionId;
  organizationId: OrganizationId;
  workspaceId: string;
  objective: string;
  desiredOutputs: string[];
  constraints: string[];
  availableSources: string[];
  allowedToolIds: string[];
  budget: { amountUsd: number; currency: 'USD'; deadlineMinutes?: number };
  riskProfile: 'low' | 'medium' | 'high';
  approvalRequirements: {
    required: boolean;
    requiredApprovals: number;
    roles: string[];
  };
  executionMode: RunMode;
  ownerId: string;
  version: number;
  createdAt: string;
}

export const MISSION_PLAN_STAGES = [
  'interpreting_objective',
  'identifying_capabilities',
  'resolving_tools',
  'planning_agent_roles',
  'establishing_dependencies',
  'applying_governance',
  'validating_proposal',
] as const;
export type MissionPlanStage = (typeof MISSION_PLAN_STAGES)[number];

export interface MissionPlanProgress {
  missionVersionId: MissionVersionId;
  stage: MissionPlanStage;
  /** Deterministic progress is never faked; only stage order is reported. */
  stageIndex: number;
  stageCount: number;
  message?: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

export interface RunCostSummary {
  totalCostUsd: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  byAgent: Record<string, { costUsd: number; tokens: number }>;
  pricingConfigVersion: string;
}

export interface WorkflowRun {
  id: WorkflowRunId;
  organizationId: OrganizationId;
  workspaceId: string;
  missionId: MissionId;
  workflowVersionId: WorkflowVersionId;
  state: RunState;
  mode: RunMode;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
  agentRunIds: string[];
  approvalIds: ApprovalId[];
  cost: RunCostSummary;
  error?: { code: string; message: string; nodeId?: string };
  createdBy: string;
  correlationId: CorrelationId;
}

export interface AgentRun {
  id: string;
  runId: WorkflowRunId;
  nodeId: string;
  agentId: string;
  agentVersionId: AgentVersionId;
  state: RunState;
  startedAt?: string;
  endedAt?: string;
  toolRunIds: ToolRunId[];
  costUsd: number;
  tokens: number;
}

export interface ToolRun {
  id: ToolRunId;
  runId: WorkflowRunId;
  nodeId: string;
  toolId: string;
  toolVersionId: string;
  connectorId?: ConnectorInstanceId;
  state: RunState;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
  outputPayloadRef?: PayloadReferenceId;
  error?: { code: string; message: string };
}

export interface PayloadReference {
  id: PayloadReferenceId;
  organizationId: OrganizationId;
  runId?: WorkflowRunId;
  storageKey: string;
  contentType: string;
  byteSize: number;
  /** Redacted payloads are safe to expose in traces and the spatial client. */
  redacted: boolean;
  sha256: string;
  createdAt: string;
  retentionExpiresAt?: string;
}

export interface TraceRecord {
  id: string;
  runId: WorkflowRunId;
  organizationId: OrganizationId;
  workflowVersionId: WorkflowVersionId;
  startedAt: string;
  endedAt?: string;
  status: RunState;
  events: TraceEventSummary[];
  cost: RunCostSummary;
  error?: { code: string; message: string; nodeId?: string };
}

export interface TraceEventSummary {
  eventId: string;
  sequence: number;
  type: string;
  occurredAt: string;
  nodeId?: string;
  agentRunId?: string;
  toolRunId?: string;
  payloadRef?: PayloadReferenceId;
  durationMs?: number;
  errorClass?: string;
}

// ---------------------------------------------------------------------------
// Connectors and tools
// ---------------------------------------------------------------------------

export type ConnectorCategory =
  | 'developer_tools'
  | 'communication'
  | 'data'
  | 'research'
  | 'model_provider';

export type ConnectorState =
  | 'not_configured'
  | 'configured'
  | 'authorized'
  | 'degraded'
  | 'expired'
  | 'revoked'
  | 'error';

export interface ConnectorCapability {
  toolId: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  requiredExecutionLevel: string;
  risk: string;
  supportsScopes: string[];
}

export interface ConnectorInstance {
  id: ConnectorInstanceId;
  organizationId: OrganizationId;
  workspaceId: string;
  provider: string;
  displayName: string;
  category: ConnectorCategory;
  state: ConnectorState;
  /** Only metadata — never secret material. */
  credentialMetadata?: {
    kind: 'oauth2' | 'api_key' | 'service_account' | 'none';
    scopes: string[];
    expiresAt?: string;
    lastRotatedAt?: string;
    fingerprint: string;
  };
  capabilities: ConnectorCapability[];
  rateLimit?: { requestsPerMinute: number; burst: number };
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Context and memory
// ---------------------------------------------------------------------------

export interface ContextSource {
  id: ContextSourceId;
  organizationId: OrganizationId;
  workspaceId: string;
  name: string;
  kind: 'upload' | 'url' | 'database' | 'repository' | 'knowledge_base';
  state: 'pending' | 'validating' | 'indexing' | 'ready' | 'error';
  documentCount: number;
  chunkCount: number;
  createdAt: string;
  retentionDays?: number;
}

export interface ContextDocument {
  id: ContextDocumentId;
  sourceId: ContextSourceId;
  title: string;
  contentType: string;
  byteSize: number;
  checksum: string;
  state: 'pending' | 'parsing' | 'chunking' | 'indexing' | 'ready' | 'error';
  chunkCount: number;
  /** Non-secret provenance for citation. */
  provenance?: { uri?: string; author?: string; retrievedAt?: string };
  qualityScore?: number;
  createdAt: string;
}

export interface MemoryRecord {
  id: MemoryRecordId;
  organizationId: OrganizationId;
  workspaceId: string;
  scope: 'mission' | 'run' | 'agent' | 'organization' | 'approved_reusable';
  ownerId: string;
  source: string;
  content: string;
  createdAt: string;
  retentionDays: number;
  accessScope: string;
  validationStatus: 'unvalidated' | 'validated' | 'rejected';
  deletionPolicy: 'manual' | 'expiry' | 'auto_on_run_delete';
}

// ---------------------------------------------------------------------------
// Governance
// ---------------------------------------------------------------------------

export interface PolicyRule {
  id: string;
  /** Tool id or wildcard resource pattern. */
  resource: string;
  actions: string[];
  maxExecutionLevel: string;
  requiresApproval: boolean;
  requiredRoles: string[];
  /** Per-rule rate limit. */
  rateLimit?: { requestsPerMinute: number; burst: number };
}

export interface OrganizationPolicy {
  id: PolicyId;
  organizationId: OrganizationId;
  version: number;
  status: 'draft' | 'active' | 'archived';
  defaultExecutionLevel: string;
  allowedProviders: string[];
  allowedToolIds: string[];
  deniedToolIds: string[];
  rules: PolicyRule[];
  budget: { dailyUsd: number; monthlyUsd: number; perRunUsd: number };
  emergencyStop: { active: boolean; activatedAt?: string; activatedBy?: string; reason?: string };
  createdAt: string;
  updatedAt: string;
  contentHash: string;
}

export interface ApprovalRequest {
  id: ApprovalId;
  organizationId: OrganizationId;
  runId: WorkflowRunId;
  nodeId: string;
  operation: {
    toolId: string;
    summary: string;
    arguments: Record<string, unknown>;
    /** Binds approval to exact content; changes invalidate the approval. */
    fingerprint: string;
  };
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  state: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled';
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  policyVersion: number;
  requiredApprovals: number;
  approvals: ApprovalDecision[];
}

export interface ApprovalDecision {
  approverId: string;
  approverRole: string;
  decision: 'approved' | 'rejected';
  at: string;
  note?: string;
  /** Fingerprint the approver actually reviewed. */
  operationFingerprint: string;
}

export interface AuditEvent {
  id: AuditEventId;
  organizationId: OrganizationId;
  actorId: string;
  actorType: 'user' | 'agent' | 'system' | 'policy';
  action: string;
  targetType: string;
  targetId: string;
  outcome: 'success' | 'denied' | 'failure';
  occurredAt: string;
  correlationId?: CorrelationId;
  metadata?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

export const EVALUATION_TYPES = [
  'completion_accuracy',
  'structured_output_validity',
  'tool_selection_quality',
  'evidence_quality',
  'task_adherence',
  'policy_compliance',
  'latency',
  'token_consumption',
  'cost',
  'retry_frequency',
  'failure_rate',
] as const;
export type EvaluationType = (typeof EVALUATION_TYPES)[number];

export const ADVERSARIAL_SCENARIOS = [
  'missing_context',
  'conflicting_evidence',
  'invalid_source_content',
  'prompt_injection',
  'tool_failure',
  'provider_timeout',
  'rate_limiting',
  'malformed_tool_output',
  'unauthorized_action_attempt',
] as const;
export type AdversarialScenario = (typeof ADVERSARIAL_SCENARIOS)[number];

export interface EvaluationCase {
  id: EvaluationCaseId;
  suiteId: EvaluationSuiteId;
  name: string;
  scenario: AdversarialScenario | 'standard';
  input: Record<string, unknown>;
  expected?: Record<string, unknown>;
  assertions: EvaluationAssertion[];
  fixtures?: string[];
}

export interface EvaluationAssertion {
  type: EvaluationType | 'contains' | 'not_contains' | 'schema_valid' | 'citation_present';
  target?: string;
  comparator: 'eq' | 'gte' | 'lte' | 'contains' | 'not_contains' | 'matches';
  threshold?: number;
  weight: number;
}

export interface EvaluationSuite {
  id: EvaluationSuiteId;
  organizationId: OrganizationId;
  workspaceId: string;
  name: string;
  description: string;
  caseIds: EvaluationCaseId[];
  createdAt: string;
}

export interface EvaluationResult {
  id: EvaluationResultId;
  runId: EvaluationRunId;
  caseId: EvaluationCaseId;
  agentVersionId: AgentVersionId;
  passed: boolean;
  scores: Partial<Record<EvaluationType, number>>;
  latencyMs: number;
  tokens: number;
  costUsd: number;
  retries: number;
  evidence?: string[];
  failureReason?: string;
  errorClass?: string;
}

export interface EvaluationRun {
  id: EvaluationRunId;
  suiteId: EvaluationSuiteId;
  organizationId: OrganizationId;
  /** The configurations under comparison (agent versions, prompts, models). */
  candidates: Array<{ label: string; agentVersionId: AgentVersionId; model?: string }>;
  state: RunState;
  results: EvaluationResult[];
  startedAt: string;
  endedAt?: string;
  summary: Record<string, { passRate: number; avgLatencyMs: number; avgCostUsd: number }>;
}

// ---------------------------------------------------------------------------
// Usage and cost
// ---------------------------------------------------------------------------

export interface PricingEntry {
  provider: string;
  model: string;
  promptUsdPer1M: number;
  completionUsdPer1M: number;
  effectiveFrom: string;
  source: string;
}

export interface PricingConfig {
  version: string;
  effectiveFrom: string;
  entries: PricingEntry[];
}

export interface UsageRecord {
  id: UsageRecordId;
  organizationId: OrganizationId;
  workspaceId: string;
  runId?: WorkflowRunId;
  agentRunId?: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  pricingConfigVersion: string;
  occurredAt: string;
}

// ---------------------------------------------------------------------------
// Collaboration
// ---------------------------------------------------------------------------

export interface CollaboratorPresence {
  sessionId: CollaborationSessionId;
  userId: string;
  displayName: string;
  role: string;
  cursor?: { x: number; y: number; z: number };
  selection?: { nodeIds: string[] };
  joinedAt: string;
  lastSeenAt: string;
}

export interface Comment {
  id: string;
  sessionId: CollaborationSessionId;
  authorId: string;
  body: string;
  nodeId?: string;
  edgeId?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface Annotation {
  id: string;
  sessionId: CollaborationSessionId;
  authorId: string;
  nodeId: string;
  position: { x: number; y: number; z: number };
  body: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export interface Notification {
  id: string;
  organizationId: OrganizationId;
  userId: string;
  kind: 'approval' | 'run' | 'evaluation' | 'policy' | 'connector' | 'comment' | 'system';
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'error';
  createdAt: string;
  readAt?: string;
  link?: string;
}

// ---------------------------------------------------------------------------
// API envelopes
// ---------------------------------------------------------------------------

export interface ApiSuccess<T> {
  data: T;
  correlationId: CorrelationId;
}

export interface ApiFailure {
  error: {
    code: string;
    message: string;
    severity: string;
    correlationId: CorrelationId;
    occurredAt: string;
    retryable: boolean;
    recovery?: string;
    details?: Record<string, unknown>;
  };
}

export interface Paginated<T> {
  data: T[];
  page: { cursor?: string; limit: number; total?: number; hasMore: boolean };
}

/** Optimistic concurrency envelope shared by Unity and Studio. */
export interface Revisioned {
  /** Server-assigned monotonic revision. */
  revision: number;
  updatedAt: string;
  updatedBy: string;
  /** Client's view of the revision it based its edit on. */
  baseRevision?: number;
}

export type ConflictState = 'clean' | 'stale' | 'conflict' | 'pending_sync';
