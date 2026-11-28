/**
 * The WEFT workflow graph model.
 *
 * A workflow is a typed directed graph. Every edge expresses a real dependency
 * (data) or a real control relationship (control). Incompatible connections are
 * rejected by the validator, never by convention.
 */

import type {
  AgentId,
  AgentVersionId,
  ExecutionLevel,
  RiskClassification,
  ToolDefinitionId,
  ToolVersionId,
  WorkflowEdgeId,
  WorkflowNodeId,
  WorkflowVersionId,
} from './ids.js';

export const WORKFLOW_NODE_KINDS = [
  'agent',
  'tool',
  'trigger',
  'input',
  'output',
  'context_source',
  'memory',
  'transform',
  'condition',
  'parallel_branch',
  'join',
  'verification_gate',
  'approval_gate',
  'delay',
  'retry',
  'exception_handler',
  'end',
] as const;
export type WorkflowNodeKind = (typeof WORKFLOW_NODE_KINDS)[number];

export const EDGE_TYPES = ['data', 'control', 'approval', 'error', 'memory'] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];

export interface Position3 {
  x: number;
  y: number;
  z: number;
}

export interface SchemaRef {
  /** Logical schema name, e.g. `incident.signal`. */
  name: string;
  /** JSON Schema (draft 2020-12 subset). */
  jsonSchema: Record<string, unknown>;
  version: string;
}

export interface JsonSchemaField {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'null';
  description?: string;
  items?: JsonSchemaField;
  properties?: Record<string, JsonSchemaField>;
  required?: string[];
  enum?: string[];
}

export interface WorkflowNodeBase {
  id: WorkflowNodeId;
  kind: WorkflowNodeKind;
  name: string;
  position: Position3;
  /** Schema produced by this node. */
  outputSchema?: SchemaRef;
  /** Schema consumed by this node. */
  inputSchema?: SchemaRef;
  /** Human-facing note. */
  description?: string;
  /** Node-level policy constraints. */
  executionLevel?: ExecutionLevel;
  risk?: RiskClassification;
  /** Milliseconds. */
  timeoutMs?: number;
  /** Whether the node may be retried automatically. */
  retryable?: boolean;
  maxRetries?: number;
  /** Free-form configuration, validated per node kind. */
  config?: Record<string, unknown>;
}

export interface AgentNode extends WorkflowNodeBase {
  kind: 'agent';
  agentId: AgentId;
  agentVersionId: AgentVersionId;
  toolIds: ToolDefinitionId[];
}

export interface ToolNode extends WorkflowNodeBase {
  kind: 'tool';
  toolDefinitionId: ToolDefinitionId;
  toolVersionId: ToolVersionId;
  connectorId?: string;
  requiredExecutionLevel: ExecutionLevel;
}

export interface TriggerNode extends WorkflowNodeBase {
  kind: 'trigger';
  triggerType: 'manual' | 'schedule' | 'webhook' | 'event' | 'mission_generated';
}

export interface InputNode extends WorkflowNodeBase {
  kind: 'input';
  required: boolean;
  defaultValue?: unknown;
}

export interface OutputNode extends WorkflowNodeBase {
  kind: 'output';
  format: 'json' | 'markdown' | 'text' | 'report';
}

export interface ContextSourceNode extends WorkflowNodeBase {
  kind: 'context_source';
  contextSourceId: string;
  retrievalMode: 'relevance' | 'recent' | 'full' | 'pinned';
  maxChunks: number;
}

export interface MemoryNode extends WorkflowNodeBase {
  kind: 'memory';
  memoryScope: 'mission' | 'run' | 'agent' | 'organization' | 'approved_reusable';
  writePolicy: 'none' | 'on_success' | 'always';
}

export interface TransformNode extends WorkflowNodeBase {
  kind: 'transform';
  transformType: 'template' | 'json_path' | 'code' | 'map';
  expression?: string;
  mapping?: Record<string, string>;
}

export interface ConditionNode extends WorkflowNodeBase {
  kind: 'condition';
  expression: string;
  trueLabel: string;
  falseLabel: string;
}

export interface ParallelBranchNode extends WorkflowNodeBase {
  kind: 'parallel_branch';
  branchCount: number;
}

export interface JoinNode extends WorkflowNodeBase {
  kind: 'join';
  strategy: 'all' | 'any' | 'count';
  count?: number;
}

export interface VerificationGateNode extends WorkflowNodeBase {
  kind: 'verification_gate';
  verifierAgentId: AgentId;
  criteria: string[];
  onFailure: 'fail_run' | 'route_to_exception' | 'request_approval';
}

export interface ApprovalGateNode extends WorkflowNodeBase {
  kind: 'approval_gate';
  requiredRole: string;
  requiredApprovals: number;
  expiryMinutes: number;
  /** Binds approval to an exact operation fingerprint. */
  bindToOperationFingerprint: boolean;
  allowedOperations: string[];
}

export interface DelayNode extends WorkflowNodeBase {
  kind: 'delay';
  durationMs: number;
}

export interface RetryNode extends WorkflowNodeBase {
  kind: 'retry';
  backoff: 'fixed' | 'exponential';
  initialDelayMs: number;
  maxAttempts: number;
  backoffFactor: number;
}

export interface ExceptionHandlerNode extends WorkflowNodeBase {
  kind: 'exception_handler';
  handlesKinds: WorkflowNodeKind[];
  action: 'retry' | 'fallback' | 'abort' | 'notify';
  fallbackNodeId?: WorkflowNodeId;
}

export interface EndNode extends WorkflowNodeBase {
  kind: 'end';
  outcome: 'success' | 'failure' | 'neutral';
}

export type WorkflowNode =
  | AgentNode
  | ToolNode
  | TriggerNode
  | InputNode
  | OutputNode
  | ContextSourceNode
  | MemoryNode
  | TransformNode
  | ConditionNode
  | ParallelBranchNode
  | JoinNode
  | VerificationGateNode
  | ApprovalGateNode
  | DelayNode
  | RetryNode
  | ExceptionHandlerNode
  | EndNode;

export interface WorkflowEdge {
  id: WorkflowEdgeId;
  sourceId: WorkflowNodeId;
  targetId: WorkflowNodeId;
  type: EdgeType;
  /** Port name on the source node. */
  sourcePort: string;
  /** Port name on the target node. */
  targetPort: string;
  /** Transformation applied to the payload on this edge. */
  transform?: {
    type: 'template' | 'json_path' | 'map';
    expression?: string;
    mapping?: Record<string, string>;
  };
  /** Required execution level for the payload to cross this edge. */
  requiredExecutionLevel?: ExecutionLevel;
  schemaName?: string;
  validation: 'valid' | 'invalid' | 'unchecked';
  validationMessage?: string;
  version: number;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface WorkflowVersion {
  id: WorkflowVersionId;
  definitionId: string;
  workspaceId: string;
  version: number;
  status: 'draft' | 'published' | 'deprecated';
  graph: WorkflowGraph;
  /** Fingerprint used to bind human approvals to exact workflow content. */
  contentHash: string;
  createdAt: string;
  createdBy: string;
  publishedAt?: string;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export const VALIDATION_SEVERITIES = ['error', 'warning', 'info'] as const;
export type ValidationSeverity = (typeof VALIDATION_SEVERITIES)[number];

export const VALIDATION_CODES = [
  'MISSING_INPUT',
  'MISSING_OUTPUT',
  'UNREACHABLE_NODE',
  'CIRCULAR_DEPENDENCY',
  'INVALID_CYCLE',
  'INCOMPATIBLE_SCHEMA',
  'TOOL_UNAVAILABLE',
  'MISSING_PERMISSION',
  'MISSING_CREDENTIAL',
  'INVALID_APPROVAL_CONFIG',
  'MISSING_ERROR_HANDLER',
  'RESOURCE_BUDGET_VIOLATION',
  'UNCONNECTED_NODE',
  'MISSING_JOIN',
  'INVALID_BRANCH',
  'BROKEN_REFERENCE',
  'VERSION_MISMATCH',
  'EXCESSIVE_DEPTH',
  'CYCLE_POLICY',
] as const;
export type ValidationCode = (typeof VALIDATION_CODES)[number];

export interface ValidationIssue {
  code: ValidationCode;
  severity: ValidationSeverity;
  message: string;
  /** The spatial object the issue points at. */
  nodeId?: WorkflowNodeId;
  edgeId?: WorkflowEdgeId;
  details?: Record<string, unknown>;
}

export interface ValidationReport {
  workflowVersionId: string;
  valid: boolean;
  errors: number;
  warnings: number;
  issues: ValidationIssue[];
  checkedAt: string;
}

// ---------------------------------------------------------------------------
// Scheduling / topology helpers shared by clients
// ---------------------------------------------------------------------------

export interface GraphTopology {
  roots: WorkflowNodeId[];
  leaves: WorkflowNodeId[];
  depths: Record<string, number>;
  /** Longest path length in nodes — used for the excessive-depth check. */
  maxDepth: number;
  /** Nodes participating in a cycle. */
  cyclicNodeIds: string[];
  topologicalOrder: string[] | null;
}

export function computeTopology(graph: WorkflowGraph): GraphTopology {
  const nodeIds = new Set(graph.nodes.map((n) => n.id as string));
  const indegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const node of graph.nodes) {
    indegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }
  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.sourceId) || !nodeIds.has(edge.targetId)) continue;
    adjacency.get(edge.sourceId)!.push(edge.targetId);
    indegree.set(edge.targetId, (indegree.get(edge.targetId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of indegree) if (deg === 0) queue.push(id);
  const order: string[] = [];
  const working = new Map(indegree);
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const deg = (working.get(next) ?? 0) - 1;
      working.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  const cyclicNodeIds = order.length === nodeIds.size ? [] : [...nodeIds].filter((id) => !order.includes(id));

  // Longest-path depth over the acyclic part.
  const depths: Record<string, number> = {};
  for (const id of order) {
    const incoming = graph.edges.filter((e) => e.targetId === id);
    const depth = incoming.length === 0 ? 0 : Math.max(...incoming.map((e) => depths[e.sourceId] ?? 0)) + 1;
    depths[id] = depth;
  }
  const maxDepth = order.length ? Math.max(...order.map((id) => depths[id] ?? 0)) + 1 : 0;

  const roots = [...nodeIds].filter((id) => (indegree.get(id) ?? 0) === 0) as WorkflowNodeId[];
  const leaves = [...nodeIds].filter((id) => (adjacency.get(id) ?? []).length === 0) as WorkflowNodeId[];

  return {
    roots,
    leaves,
    depths,
    maxDepth,
    cyclicNodeIds,
    topologicalOrder: order.length === nodeIds.size ? order : null,
  };
}
