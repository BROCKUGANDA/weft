/**
 * Core execution types for the workflow engine.
 *
 * The orchestration layer is deterministic: every non-deterministic effect
 * (model calls, tool calls, verification, approvals, timers, persistence)
 * crosses the `ActivityPort` boundary. Both the in-memory runner and the
 * Temporal workflow drive the very same `GraphExecutor` through this port.
 */

import type {
  AgentNode,
  AgentRunId,
  ApprovalDecision,
  ApprovalId,
  ApprovalRequest,
  ConnectorInstanceId,
  CorrelationId,
  EventId,
  ExecutionLevel,
  MissionId,
  OrganizationId,
  PayloadReferenceId,
  RiskClassification,
  RunMode,
  RunState,
  ToolNode,
  ToolRunId,
  TraceRecordId,
  VerificationGateNode,
  WorkflowNode,
  WorkflowRunId,
  WorkflowVersion,
  WorkflowNodeId,
} from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';

// ---------------------------------------------------------------------------
// Run context
// ---------------------------------------------------------------------------

export interface RunBudget {
  maxCostUsd: number;
  /** Percentage of the cost budget at which a `budget.warning` is emitted. */
  warnAtPercent: number;
  maxTokens: number;
}

export interface RunContext {
  runId: WorkflowRunId;
  organizationId: OrganizationId;
  workspaceId: string;
  missionId?: MissionId;
  workflowVersionId: string;
  workflowDefinitionId: string;
  correlationId: CorrelationId;
  mode: RunMode;
  createdBy: string;
  inputs: Record<string, unknown>;
  budget: RunBudget;
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

export interface ActivityOutput {
  output: unknown;
  costUsd: number;
  tokens: number;
  agentRunId?: AgentRunId;
  toolRunId?: ToolRunId;
  outputPayloadRef?: string;
  error?: { code: string; message: string; retryable: boolean; errorClass?: string };
}

export interface VerificationOutcome {
  passed: boolean;
  findings: string[];
  costUsd?: number;
  tokens?: number;
}

export interface ApprovalOutcome {
  decision: 'approved' | 'rejected' | 'expired';
  approvals: ApprovalDecision[];
}

/** What the executor hands to the approval activity; `id` is filled by the host. */
export interface ApprovalRequestSpec {
  approvalId: ApprovalId;
  nodeId: string;
  summary: string;
  requiredRole: string;
  requiredApprovals: number;
  allowedOperations: string[];
  /** Binds the human decision to the exact workflow content + operation. */
  fingerprint: string;
  /** 0 disables expiry. */
  expiryMs: number;
}

export interface ActivityPort {
  invokeAgent(ctx: RunContext, node: AgentNode, input: unknown, signal: AbortSignal): Promise<ActivityOutput>;
  invokeTool(ctx: RunContext, node: ToolNode, input: unknown, signal: AbortSignal): Promise<ActivityOutput>;
  verifyOutput(
    ctx: RunContext,
    node: VerificationGateNode,
    payload: unknown,
    signal: AbortSignal,
  ): Promise<VerificationOutcome>;
  waitForApproval(ctx: RunContext, request: ApprovalRequestSpec, signal: AbortSignal): Promise<ApprovalOutcome>;
  waitDelay(ctx: RunContext, ms: number, signal: AbortSignal): Promise<void>;
  persistPayload(ctx: RunContext, node: WorkflowNode, value: unknown): Promise<{ payloadRef: string }>;
  /** Durable append of one envelope; must be awaited so ordering is preserved. */
  recordEvent(ctx: RunContext, envelope: EventEnvelope): Promise<void>;
  /**
   * Optional durable checkpoint hook: when present, the executor invokes it
   * after the checkpoint store saves a per-node checkpoint. Hosts without it
   * keep working (checkpoint store alone remains authoritative in-memory).
   */
  saveCheckpoint?(ctx: RunContext, checkpoint: WorkflowCheckpoint): Promise<void>;
}

// ---------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------

export interface PolicySnapshot {
  emergencyStop: { active: boolean; reason?: string };
  defaultExecutionLevel: ExecutionLevel;
  allowedToolIds: string[];
  deniedToolIds: string[];
  maxRisk?: RiskClassification;
  requireApprovalForLevel: Partial<Record<ExecutionLevel, boolean>>;
  budget: { perRunUsd: number; dailyUsd: number; monthlyUsd: number };
}

export interface StepRequest {
  nodeId: string;
  nodeKind: string;
  /** Owning organization, so snapshot providers can resolve per-tenant policy. */
  organizationId?: string;
  agentId?: string;
  toolId?: string;
  connectorId?: ConnectorInstanceId;
  requestedLevel?: ExecutionLevel;
  risk?: RiskClassification;
}

export type PolicyDecision =
  | { allowed: true; requiresApproval: false }
  | { allowed: true; requiresApproval: true; reason: string };

// ---------------------------------------------------------------------------
// Checkpoints
// ---------------------------------------------------------------------------

export interface WorkflowCheckpoint {
  id: string;
  runId: WorkflowRunId;
  workflowVersionId: string;
  name: string;
  nodeId: string;
  state: RunState;
  capturedAt: string;
  sequence: number;
  /** Outputs of every node completed up to and including this checkpoint. */
  completedOutputs: Record<string, unknown>;
  inputs: Record<string, unknown>;
  costUsd: number;
  tokens: number;
}

export interface CheckpointStore {
  save(checkpoint: WorkflowCheckpoint): Promise<void>;
  list(runId: WorkflowRunId): Promise<WorkflowCheckpoint[]>;
  get(checkpointId: string): Promise<WorkflowCheckpoint | undefined>;
}

// ---------------------------------------------------------------------------
// Runner surface
// ---------------------------------------------------------------------------

export type ControlAction = 'pause' | 'resume' | 'cancel' | 'retry_from_checkpoint';

export interface StartRunRequest {
  /**
   * Optional host-generated run id. Hosts that durably record the run before
   * starting execution (core-api) supply it so event/envelope run ids match
   * the record from the first event; runners generate one when absent.
   */
  runId?: string;
  workflowVersionId: string;
  organizationId: OrganizationId;
  workspaceId: string;
  missionId?: MissionId;
  mode: RunMode;
  inputs: Record<string, unknown>;
  createdBy: string;
  correlationId?: CorrelationId;
  budget?: Partial<RunBudget>;
  idempotencyKey?: string;
  /** When branching from a checkpoint: the new run continues a prior run. */
  seedCompletedOutputs?: Record<string, unknown>;
  /** First sequence number emitted by this execution (rehydration continuity). */
  initialSequence?: number;
  branchedFromRunId?: WorkflowRunId;
  branchedFromCheckpointId?: string;
}

export interface RunResult {
  runId: WorkflowRunId;
  state: RunState;
  outcome?: 'success' | 'failure' | 'neutral';
  outputs: Record<string, unknown>;
  costUsd: number;
  tokens: number;
  payloadRef?: string;
  error?: { code: string; message: string; nodeId?: string };
}

export interface RunStateSnapshot {
  runId: WorkflowRunId;
  state: RunState;
  sequence: number;
  currentNodeIds: string[];
  costUsd: number;
  tokens: number;
  result?: RunResult;
}

export interface RunHandle {
  runId: WorkflowRunId;
  result: Promise<RunResult>;
  snapshot(): RunStateSnapshot;
}

export interface WorkflowRunner {
  start(request: StartRunRequest): Promise<RunHandle>;
  control(
    runId: string,
    action: ControlAction,
    options?: { checkpointId?: string; reason?: string; organizationId?: string },
  ): Promise<RunStateSnapshot>;
  /**
   * Synchronous for the in-memory runner; the Temporal runner resolves the
   * state through a workflow query, so callers await the result.
   */
  getState(runId: string): RunStateSnapshot | undefined | Promise<RunStateSnapshot | undefined>;
}

// ---------------------------------------------------------------------------
// Executor control plane (runner-provided)
// ---------------------------------------------------------------------------

export interface ExecutorControl {
  isCancelled(): boolean;
  waitWhilePaused(): Promise<void>;
  signal(): AbortSignal;
}

export interface ExecutorIds {
  agentRunId(seed: string): AgentRunId;
  toolRunId(seed: string): ToolRunId;
  approvalId(seed: string): ApprovalId;
  payloadRef(seed: string): PayloadReferenceId;
  checkpointId(seed: string): string;
  traceId(seed: string): TraceRecordId;
}

export interface WorkflowNodeIds {
  [key: string]: WorkflowNodeId | undefined;
}
