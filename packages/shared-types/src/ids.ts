/**
 * Canonical identifier and enum vocabulary for WEFT.
 *
 * Every identifier in the platform is prefixed and structurally typed so that a
 * bare string can never be mistaken for a different kind of object. These names
 * are the single source of truth: the Unity client, the web studio, the NestJS
 * API, the Python runtime and the SQL migrations all reference them.
 */

export const ID_PREFIXES = {
  organization: 'org',
  workspace: 'wsp',
  membership: 'mem',
  mission: 'mis',
  missionVersion: 'misv',
  agent: 'agt',
  agentVersion: 'agv',
  toolDefinition: 'tool',
  toolVersion: 'tlv',
  connectorInstance: 'cnx',
  workflowDefinition: 'wfd',
  workflowVersion: 'wfv',
  workflowNode: 'wfn',
  workflowEdge: 'wfe',
  workflowRun: 'run',
  agentRun: 'arun',
  toolRun: 'trun',
  traceRecord: 'trc',
  payloadReference: 'plr',
  approval: 'apr',
  auditEvent: 'aud',
  evaluationSuite: 'esu',
  evaluationCase: 'esc',
  evaluationRun: 'erun',
  evaluationResult: 'eres',
  contextSource: 'csrc',
  contextDocument: 'cdoc',
  memoryRecord: 'mem',
  collaborationSession: 'collab',
  comment: 'cmt',
  annotation: 'anno',
  usageRecord: 'usg',
  notification: 'ntf',
  policy: 'pol',
  missionTemplate: 'mtpl',
  event: 'evt',
  request: 'req',
} as const;

export type IdPrefix = (typeof ID_PREFIXES)[keyof typeof ID_PREFIXES];

/**
 * Identifiers are validated at runtime (see `@weft/validation-schemas`), while
 * the compile-time brand is deliberately *optional*: database rows, JSON
 * clients and migration scripts legitimately carry plain strings, and forcing
 * a hard nominal cast on every boundary would push unsafe casts into the very
 * layers that need runtime validation most. The optional brand still gives
 * editors and documentation the nominal name (`AgentId`, `WorkflowRunId`, …).
 */
export type Branded<K extends string, B extends string> = string & {
  readonly __brand?: `${K}:${B}`;
};

export type OrganizationId = Branded<'OrganizationId', 'org'>;
export type WorkspaceId = Branded<'WorkspaceId', 'wsp'>;
export type MembershipId = Branded<'MembershipId', 'mem'>;
export type MissionId = Branded<'MissionId', 'mis'>;
export type MissionVersionId = Branded<'MissionVersionId', 'misv'>;
export type AgentId = Branded<'AgentId', 'agt'>;
export type AgentVersionId = Branded<'AgentVersionId', 'agv'>;
export type ToolDefinitionId = Branded<'ToolDefinitionId', 'tool'>;
export type ToolVersionId = Branded<'ToolVersionId', 'tlv'>;
export type ConnectorInstanceId = Branded<'ConnectorInstanceId', 'cnx'>;
export type WorkflowDefinitionId = Branded<'WorkflowDefinitionId', 'wfd'>;
export type WorkflowVersionId = Branded<'WorkflowVersionId', 'wfv'>;
export type WorkflowNodeId = Branded<'WorkflowNodeId', 'wfn'>;
export type WorkflowEdgeId = Branded<'WorkflowEdgeId', 'wfe'>;
export type WorkflowRunId = Branded<'WorkflowRunId', 'run'>;
export type AgentRunId = Branded<'AgentRunId', 'arun'>;
export type ToolRunId = Branded<'ToolRunId', 'trun'>;
export type TraceRecordId = Branded<'TraceRecordId', 'trc'>;
export type PayloadReferenceId = Branded<'PayloadReferenceId', 'plr'>;
export type ApprovalId = Branded<'ApprovalId', 'apr'>;
export type AuditEventId = Branded<'AuditEventId', 'aud'>;
export type EvaluationSuiteId = Branded<'EvaluationSuiteId', 'esu'>;
export type EvaluationCaseId = Branded<'EvaluationCaseId', 'esc'>;
export type EvaluationRunId = Branded<'EvaluationRunId', 'erun'>;
export type EvaluationResultId = Branded<'EvaluationResultId', 'eres'>;
export type ContextSourceId = Branded<'ContextSourceId', 'csrc'>;
export type ContextDocumentId = Branded<'ContextDocumentId', 'cdoc'>;
export type MemoryRecordId = Branded<'MemoryRecordId', 'mem'>;
export type CollaborationSessionId = Branded<'CollaborationSessionId', 'collab'>;
export type CommentId = Branded<'CommentId', 'cmt'>;
export type AnnotationId = Branded<'AnnotationId', 'anno'>;
export type UsageRecordId = Branded<'UsageRecordId', 'usg'>;
export type NotificationId = Branded<'NotificationId', 'ntf'>;
export type PolicyId = Branded<'PolicyId', 'pol'>;
export type MissionTemplateId = Branded<'MissionTemplateId', 'mtpl'>;
export type EventId = Branded<'EventId', 'evt'>;
export type CorrelationId = Branded<'CorrelationId', 'req'>;

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** Builds a prefixed identifier from a ULID-shaped suffix. */
export function makeId<K extends keyof typeof ID_PREFIXES>(
  kind: K,
  suffix: string,
): Branded<K, (typeof ID_PREFIXES)[K]> {
  if (!ULID.test(suffix)) {
    throw new Error(`Invalid id suffix for ${kind}: ${suffix}`);
  }
  return `${kind}_${suffix}` as Branded<K, (typeof ID_PREFIXES)[K]>;
}

export function isWeftId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$/.test(value);
}

/** Extracts the kind prefix of a WEFT identifier. */
export function idKind(value: string): string | undefined {
  const match = /^([a-z]{2,8})_/.exec(value);
  return match?.[1];
}

// ---------------------------------------------------------------------------
// Lifecycles
// ---------------------------------------------------------------------------

export const AGENT_LIFECYCLE_STATES = [
  'draft',
  'configured',
  'validated',
  'testing',
  'approved',
  'published',
  'suspended',
  'archived',
] as const;
export type AgentLifecycleState = (typeof AGENT_LIFECYCLE_STATES)[number];

export const AGENT_ROLE_TEMPLATES = [
  'research',
  'analysis',
  'verification',
  'extraction',
  'planning',
  'monitoring',
  'security_investigation',
  'code_review',
  'knowledge',
  'reporting',
  'routing',
  'custom',
] as const;
export type AgentRoleTemplate = (typeof AGENT_ROLE_TEMPLATES)[number];

export const RUN_STATES = [
  'queued',
  'initializing',
  'planning',
  'running',
  'waiting_for_input',
  'waiting_for_approval',
  'retrying',
  'paused',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const;
export type RunState = (typeof RUN_STATES)[number];

export const TERMINAL_RUN_STATES: readonly RunState[] = ['completed', 'failed', 'cancelled', 'expired'];
export const ACTIVE_RUN_STATES: readonly RunState[] = [
  'queued',
  'initializing',
  'planning',
  'running',
  'waiting_for_input',
  'waiting_for_approval',
  'retrying',
  'paused',
];

export function isTerminalRunState(state: RunState): boolean {
  return TERMINAL_RUN_STATES.includes(state);
}
export function isActiveRunState(state: RunState): boolean {
  return ACTIVE_RUN_STATES.includes(state);
}

/** Visual / logical state of a single agent core during execution. */
export const AGENT_VISUAL_STATES = [
  'dormant',
  'preparing',
  'thinking',
  'tool_execution',
  'awaiting_dependency',
  'verification',
  'success',
  'warning',
  'failure',
  'cancelled',
] as const;
export type AgentVisualState = (typeof AGENT_VISUAL_STATES)[number];

// ---------------------------------------------------------------------------
// Risk and execution mode
// ---------------------------------------------------------------------------

/**
 * Operational risk levels. Ordered from least to most capable.
 * Every operation is classified by its actual effect, not by tool name.
 */
export const EXECUTION_LEVELS = ['observe', 'prepare', 'review', 'execute'] as const;
export type ExecutionLevel = (typeof EXECUTION_LEVELS)[number];

export const EXECUTION_LEVEL_RANK: Record<ExecutionLevel, number> = {
  observe: 0,
  prepare: 1,
  review: 2,
  execute: 3,
};

export function executionLevelAllows(
  granted: ExecutionLevel,
  requested: ExecutionLevel,
): boolean {
  return EXECUTION_LEVEL_RANK[granted] >= EXECUTION_LEVEL_RANK[requested];
}

export const RUN_MODES = ['simulation', 'prepared', 'authorized'] as const;
export type RunMode = (typeof RUN_MODES)[number];

/** Ordered by ascending blast radius. */
export const RISK_CLASSIFICATIONS = ['none', 'low', 'medium', 'high', 'critical'] as const;
export type RiskClassification = (typeof RISK_CLASSIFICATIONS)[number];

// ---------------------------------------------------------------------------
// Connectivity
// ---------------------------------------------------------------------------

export const CONNECTIVITY_STATES = [
  'connected',
  'degraded',
  'reconnecting',
  'offline',
  'backend_unavailable',
  'provider_unavailable',
  'connector_unavailable',
  'partial_sync',
  'auth_expired',
] as const;
export type ConnectivityState = (typeof CONNECTIVITY_STATES)[number];

// ---------------------------------------------------------------------------
// Error taxonomy (docs/api/errors.md)
// ---------------------------------------------------------------------------

export const ERROR_CODES = [
  'WEFT-AUTH-001',
  'WEFT-AUTH-002',
  'WEFT-AUTH-003',
  'WEFT-PERM-001',
  'WEFT-PERM-002',
  'WEFT-AGENT-001',
  'WEFT-AGENT-002',
  'WEFT-GRAPH-001',
  'WEFT-GRAPH-002',
  'WEFT-GRAPH-003',
  'WEFT-TOOL-001',
  'WEFT-TOOL-002',
  'WEFT-TOOL-003',
  'WEFT-MODEL-001',
  'WEFT-MODEL-002',
  'WEFT-MODEL-003',
  'WEFT-RUN-001',
  'WEFT-RUN-002',
  'WEFT-RUN-003',
  'WEFT-POLICY-001',
  'WEFT-POLICY-002',
  'WEFT-SYNC-001',
  'WEFT-SYNC-002',
  'WEFT-DATA-001',
  'WEFT-DATA-002',
  'WEFT-PLATFORM-001',
  'WEFT-PLATFORM-002',
  'WEFT-CONN-001',
  'WEFT-CONN-002',
  'WEFT-EVAL-001',
  'WEFT-INT-001',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface WeftErrorPayload {
  code: ErrorCode;
  severity: 'info' | 'warning' | 'error' | 'critical';
  message: string;
  correlationId?: CorrelationId;
  occurredAt: string;
  retryable: boolean;
  recovery?: string;
  details?: Record<string, unknown>;
}
