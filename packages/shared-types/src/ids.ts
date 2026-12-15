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
  membership: 'mbr',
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
export type MembershipId = Branded<'MembershipId', 'mbr'>;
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
  return `${ID_PREFIXES[kind]}_${suffix}` as Branded<K, (typeof ID_PREFIXES)[K]>;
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
//
// Canonical code meanings (2026-12-15). This table wins over any mirror
// comment in core-api, the Python runtime, connector-runtime, or the
// workflow engine:
//
//   WEFT-TOOL-001  tool unavailable (not registered / missing handler)
//   WEFT-TOOL-002  tool authorization expired or missing credential
//   WEFT-TOOL-003  tool execution failed (incl. output-schema mismatch, timeout)
//   WEFT-MODEL-001 provider unavailable / timeout
//   WEFT-MODEL-002 rate limited (provider)
//   WEFT-MODEL-003 malformed model response
//   WEFT-PERM-001  permission denied (incl. tool permission denied)
//   WEFT-GRAPH-001 invalid connection
//   WEFT-GRAPH-002 circular dependency
//   WEFT-GRAPH-003 broken reference / version mismatch
//   WEFT-RUN-001   execution failed
//   WEFT-RUN-002   budget exceeded
//   WEFT-RUN-003   cancellation incomplete / run timeout
//   WEFT-INT-001   integration rate limited or misconfigured (HTTP 429 kept
//                  from the core table; rate limiting at an integration
//                  boundary is the only 429 in the taxonomy)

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

/**
 * Canonical HTTP status per error code. Single source of truth: core-api
 * imports this table (it previously kept a divergent local copy) and the
 * Python runtime mirrors it literally; `scripts/check-vocabulary-parity.mjs`
 * fails CI on any drift between the copies.
 */
export const HTTP_STATUS_BY_CODE: Record<ErrorCode, number> = {
  'WEFT-AUTH-001': 401,
  'WEFT-AUTH-002': 401,
  'WEFT-AUTH-003': 401,
  'WEFT-PERM-001': 403,
  'WEFT-PERM-002': 403,
  'WEFT-AGENT-001': 422,
  'WEFT-AGENT-002': 404,
  'WEFT-GRAPH-001': 422,
  'WEFT-GRAPH-002': 404,
  'WEFT-GRAPH-003': 409,
  'WEFT-TOOL-001': 422,
  'WEFT-TOOL-002': 404,
  'WEFT-TOOL-003': 409,
  'WEFT-MODEL-001': 422,
  'WEFT-MODEL-002': 404,
  'WEFT-MODEL-003': 422,
  'WEFT-RUN-001': 409,
  'WEFT-RUN-002': 404,
  'WEFT-RUN-003': 409,
  'WEFT-POLICY-001': 403,
  'WEFT-POLICY-002': 409,
  'WEFT-SYNC-001': 409,
  'WEFT-SYNC-002': 409,
  'WEFT-DATA-001': 422,
  'WEFT-DATA-002': 404,
  'WEFT-PLATFORM-001': 503,
  'WEFT-PLATFORM-002': 500,
  'WEFT-CONN-001': 502,
  'WEFT-CONN-002': 404,
  'WEFT-EVAL-001': 422,
  'WEFT-INT-001': 429,
};

/**
 * Canonical operation fingerprint: SHA-256 hex of `parts.join('\n')`.
 * Approvals bind to this value so a human decision is tied to the exact
 * submitted operation; core-api, connector-runtime, and the workflow engine
 * all derive it here (the former FNV/stable-hash variants are deleted).
 * Implemented in pure TypeScript (no `node:crypto`) because this package is
 * also bundled for the browser Studio.
 */
export function fingerprintOperation(parts: readonly string[]): string {
  return sha256Hex(parts.join('\n'));
}

const SHA256_K: readonly number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr32(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) | 0;
}

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLengthHi = Math.floor(bytes.length / 0x20000000);
  const bitLengthLo = (bytes.length << 3) >>> 0;
  const paddedLength = (((bytes.length + 9 + 63) >> 6) << 6) || 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, bitLengthHi);
  view.setUint32(paddedLength - 4, bitLengthLo);

  let h0 = 0x6a09e667 | 0;
  let h1 = 0xbb67ae85 | 0;
  let h2 = 0x3c6ef372 | 0;
  let h3 = 0xa54ff53a | 0;
  let h4 = 0x510e527f | 0;
  let h5 = 0x9b05688c | 0;
  let h6 = 0x1f83d9ab | 0;
  let h7 = 0x5be0cd19 | 0;

  const w = new Array<number>(64);
  for (let block = 0; block < paddedLength; block += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getInt32(block + i * 4);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15]!, 7) ^ rotr32(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr32(w[i - 2]!, 17) ^ rotr32(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i++) {
      const sum1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temp1 = (h + sum1 + choice + SHA256_K[i]! + w[i]!) | 0;
      const sum0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum0 + majority) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => (word >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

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
