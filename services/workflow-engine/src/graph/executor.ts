/**
 * GraphExecutor — the shared deterministic step semantics.
 *
 * Both runners (in-memory and Temporal) drive this exact class. It walks the
 * published graph frontier-by-frontier and delegates every non-deterministic
 * effect to the injected `ActivityPort`; there are no model calls, timers,
 * crypto calls or randomness here, so execution replays byte-for-byte inside
 * a Temporal workflow.
 *
 * Sequence (spec §12.5): resolve version (runner) → resolve agents/tools
 * (activities) → policy guard before each consequential step → budgets →
 * run tasks → validate outputs → record events → branches/joins → pause at
 * approvals → persist outputs → final result → cost/telemetry.
 */

import type {
  AgentNode,
  AgentRunId,
  ApprovalDecision,
  ApprovalGateNode,
  ConditionNode,
  ExceptionHandlerNode,
  ExecutionLevel,
  JoinNode,
  RiskClassification,
  RunState,
  ToolNode,
  ToolRunId,
  VerificationGateNode,
  WorkflowNode,
  WorkflowNodeId,
  WorkflowRunId,
  WorkflowVersion,
} from '@weft/shared-types';
import type { RunContext, RunResult, RunStateSnapshot } from '../types.js';
import type {
  ActivityOutput,
  ActivityPort,
  ApprovalOutcome,
  ApprovalRequestSpec,
  CheckpointStore,
  ExecutorControl,
  ExecutorIds,
  PolicyDecision,
} from '../types.js';
import { PolicyGuard, PolicyViolationError } from '../policy/policy-guard.js';
import { RunEventLog } from '../events/event-log.js';
import { randomIdFactory } from '../ids.js';
import { fingerprintOperation } from '@weft/shared-types';
import {
  buildSchedule,
  computeReadyNodes,
  countArrivedEdges,
  markSkippedNodes,
  newFrontierState,
  pruneConditionEdges,
} from './scheduler.js';
import type { FrontierState, NodeOutcome, Schedule } from './scheduler.js';
import { applyEdgeTransform, applyTransformNode, evaluateCondition } from './expression.js';
import { WorkflowGraphError } from './scheduler.js';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class NodeExecutionFailure extends Error {
  readonly code: string;
  readonly nodeId: string;
  readonly errorClass?: string;
  readonly retryable: boolean;

  constructor(
    code: string,
    message: string,
    nodeId: string,
    options?: { errorClass?: string; retryable?: boolean },
  ) {
    super(message);
    this.name = 'NodeExecutionFailure';
    this.code = code;
    this.nodeId = nodeId;
    this.errorClass = options?.errorClass;
    this.retryable = options?.retryable ?? false;
  }
}

export class ApprovalRejectedError extends Error {
  readonly nodeId: string;
  constructor(message: string, nodeId: string) {
    super(message);
    this.name = 'ApprovalRejectedError';
    this.nodeId = nodeId;
  }
}

export class ApprovalExpiredError extends Error {
  readonly nodeId: string;
  constructor(message: string, nodeId: string) {
    super(message);
    this.name = 'ApprovalExpiredError';
    this.nodeId = nodeId;
  }
}

export class BudgetExceededError extends Error {
  readonly code = 'WEFT-RUN-002';
  constructor(message: string) {
    super(message);
    this.name = 'BudgetExceededError';
  }
}

export class RunCancelledError extends Error {
  constructor() {
    super('Run cancelled by operator');
    this.name = 'RunCancelledError';
  }
}

// ---------------------------------------------------------------------------
// Executor
// ---------------------------------------------------------------------------

export interface ExecutorOptions {
  graph: WorkflowVersion;
  activities: ActivityPort;
  policy: PolicyGuard;
  checkpoints: CheckpointStore;
  log: RunEventLog;
  /** Outputs of a prior run when branching from a checkpoint. */
  seedCompletedOutputs?: Record<string, unknown>;
  /** Random factory by default; the Temporal workflow injects a deterministic one. */
  ids?: ExecutorIds;
}

interface RetryScope {
  backoff: 'fixed' | 'exponential';
  initialDelayMs: number;
  maxAttempts: number;
  backoffFactor: number;
}

export class GraphExecutor {
  private readonly schedule: Schedule;
  private readonly frontier: FrontierState;
  private readonly ids: ExecutorIds;
  private retryScope: RetryScope | undefined;
  private costUsd = 0;
  private tokens = 0;
  private budgetWarned = false;
  private state: RunState = 'initializing';
  private finalOutcome: 'success' | 'failure' | 'neutral' | undefined;
  private finalOutputs: Record<string, unknown> = {};
  private currentNodeIds: string[] = [];
  private readonly routedOnce = new Set<string>();
  private result: RunResult | undefined;
  private ctxRunId: WorkflowRunId = '' as WorkflowRunId;
  private ctxInputs: Record<string, unknown> = {};
  private readonly options: ExecutorOptions;

  constructor(options: ExecutorOptions) {
    this.options = options;
    this.schedule = buildSchedule(options.graph.graph);
    this.frontier = newFrontierState(options.seedCompletedOutputs);
    this.ids = options.ids ?? randomIdFactory;
  }

  // -- observation ---------------------------------------------------------

  getSnapshot(): RunStateSnapshot {
    return {
      runId: this.ctxRunId,
      state: this.state,
      sequence: this.options.log.lastSequence,
      currentNodeIds: [...this.currentNodeIds],
      costUsd: this.costUsd,
      tokens: this.tokens,
      result: this.result,
    };
  }

  get totalCostUsd(): number {
    return this.costUsd;
  }

  get totalTokens(): number {
    return this.tokens;
  }

  // -- main loop -----------------------------------------------------------

  async run(ctx: RunContext, control: ExecutorControl): Promise<RunResult> {
    this.ctxRunId = ctx.runId;
    this.ctxInputs = ctx.inputs;
    const log = this.options.log;
    try {
      await log.emit('run.planning', { meta: { nodeCount: this.schedule.order.length } });
      this.state = 'running';
      await log.emit('run.started', { meta: { mode: ctx.mode } });

      for (;;) {
        if (control.isCancelled()) throw new RunCancelledError();
        await control.waitWhilePaused();
        if (control.isCancelled()) throw new RunCancelledError();

        const newlySkipped = markSkippedNodes(this.schedule, this.frontier);
        for (const nodeId of newlySkipped) {
          await log.emit('node.skipped', { nodeId, meta: { reason: 'pruned_branch' } });
        }

        const { ready, done } = computeReadyNodes(this.schedule, this.frontier);
        if (done) break;

        let passiveMarked = 0;
        const executable = ready.filter((id) => {
          const runnable = this.preparePassiveNode(id);
          if (!runnable) passiveMarked += 1;
          return runnable;
        });
        if (executable.length === 0) {
          if (passiveMarked > 0) continue; // frontier advanced; recompute
          throw new NodeExecutionFailure(
            'WEFT-GRAPH-002',
            'Scheduling deadlock: no node is ready and none can arrive',
            ctx.runId as string,
          );
        }
        this.currentNodeIds = executable;
        const settled = await Promise.allSettled(
          executable.map((nodeId) => this.executeNode(ctx, control, nodeId)),
        );
        this.currentNodeIds = [];
        const firstRejection = settled.find((entry) => entry.status === 'rejected');
        if (firstRejection && firstRejection.status === 'rejected') {
          throw firstRejection.reason;
        }
      }

      return await this.finalizeSuccess(ctx);
    } catch (error) {
      if (error instanceof RunCancelledError || control.isCancelled()) {
        return this.finalizeTerminal(ctx, 'cancelled', {
          code: 'WEFT-RUN-003',
          message: 'Run cancelled by operator',
        });
      }
      if (error instanceof ApprovalExpiredError) {
        return this.finalizeTerminal(ctx, 'expired', {
          code: 'WEFT-RUN-003',
          message: `Approval expired at node ${error.nodeId}`,
          nodeId: error.nodeId,
        });
      }
      if (error instanceof RunCancelledError || control.isCancelled()) {
        return this.finalizeTerminal(ctx, 'cancelled', {
          code: 'WEFT-RUN-003',
          message: 'Run cancelled by operator',
        });
      }
      return this.finalizeTerminal(ctx, 'failed', this.describeError(error));
    }
  }

  /** Exception-handler nodes are failure-path constructs: mark and move on. */
  private preparePassiveNode(nodeId: WorkflowNodeId): boolean {
    const node = this.schedule.byId.get(nodeId as string)!;
    if (node.kind === 'exception_handler') {
      this.frontier.completed.set(nodeId, { status: 'completed', output: { passive: true } });
      return false;
    }
    return true;
  }

  // -- node execution ------------------------------------------------------

  private async executeNode(
    ctx: RunContext,
    control: ExecutorControl,
    nodeId: WorkflowNodeId,
  ): Promise<void> {
    const node = this.schedule.byId.get(nodeId as string)!;
    const log = this.options.log;
    await log.emit('node.entered', { nodeId, meta: { kind: node.kind, name: node.name } });
    try {
      const output = await this.runNodeKind(ctx, control, node);
      this.frontier.completed.set(nodeId, { status: 'completed', output });
      await log.emit('node.exited', { nodeId, meta: { kind: node.kind } });
      await this.saveCheckpoint(ctx, node);
    } catch (error) {
      if (error instanceof PolicyViolationError) {
        await log.emit('policy.blocked', {
          nodeId,
          meta: { code: error.code, message: error.message, reason: 'policy_guard' },
        });
      }
      const handled = await this.maybeRouteException(ctx, control, node, error);
      if (!handled) throw error;
    }
  }

  private async runNodeKind(
    ctx: RunContext,
    control: ExecutorControl,
    node: WorkflowNode,
  ): Promise<unknown> {
    switch (node.kind) {
      case 'trigger':
        return { triggeredAt: new Date().toISOString(), triggerType: node.triggerType };
      case 'input': {
        const value = ctx.inputs[node.name];
        if (value === undefined && node.required) {
          if (node.defaultValue !== undefined) return node.defaultValue;
          throw new NodeExecutionFailure(
            'WEFT-GRAPH-003',
            `Missing required input "${node.name}"`,
            node.id,
          );
        }
        return value ?? node.defaultValue ?? null;
      }
      case 'agent':
        return await this.runAgentNode(ctx, control, node);
      case 'tool':
        return await this.runToolNode(ctx, control, node);
      case 'transform': {
        const value = this.gatherInputs(node.id);
        return applyTransformNode(node.transformType, node.expression, node.mapping, value);
      }
      case 'condition': {
        const outcome = evaluateCondition(node.expression, this.conditionVariables());
        this.pruneBranches(node, outcome);
        return { branch: outcome };
      }
      case 'verification_gate':
        return await this.runVerificationGate(ctx, control, node);
      case 'approval_gate':
        return await this.runApprovalGate(ctx, control, node);
      case 'delay': {
        await this.options.activities.waitDelay(ctx, node.durationMs, control.signal());
        return { waitedMs: node.durationMs };
      }
      case 'retry': {
        this.retryScope = {
          backoff: node.backoff,
          initialDelayMs: node.initialDelayMs,
          maxAttempts: node.maxAttempts,
          backoffFactor: node.backoffFactor,
        };
        return { retryConfigured: true, scope: node.name };
      }
      case 'exception_handler':
        return { passive: true };
      case 'parallel_branch':
        return { branches: node.branchCount };
      case 'join':
        return {
          strategy: node.strategy,
          joined: countArrivedEdges(this.schedule, this.frontier, node.id),
        };
      case 'context_source':
        return {
          sourceId: node.contextSourceId,
          retrievalMode: node.retrievalMode,
          chunks: node.maxChunks,
          note: 'retrieval is executed inside the agent runtime, not the orchestration layer',
        };
      case 'memory':
        return { scope: node.memoryScope, writePolicy: node.writePolicy };
      case 'output': {
        const value = this.gatherInputs(node.id);
        this.finalOutputs[node.name] = value;
        return value;
      }
      case 'end': {
        this.finalOutcome = node.outcome;
        return { outcome: node.outcome };
      }
    }
  }

  // -- agents & tools ------------------------------------------------------

  private async runAgentNode(
    ctx: RunContext,
    control: ExecutorControl,
    node: AgentNode,
  ): Promise<unknown> {
    const log = this.options.log;
    await this.authorizeStep(ctx, control, node.id, node.kind, {
      agentId: node.agentId,
      requestedLevel: node.executionLevel,
      risk: node.risk,
    });
    const agentRunId = this.ids.agentRunId(`${ctx.runId}:${node.id}`);
    await log.emit('agent.started', {
      nodeId: node.id,
      agentRunId,
      meta: { agentId: node.agentId, agentVersionId: node.agentVersionId },
    });
    const input = this.gatherInputs(node.id);
    const result = await this.runWithRetry(
      ctx,
      control,
      node,
      (_attemptIndex, signal) => this.options.activities.invokeAgent(ctx, node, input, signal),
      'agent',
      agentRunId,
    );
    await log.emit('agent.completed', {
      nodeId: node.id,
      agentRunId,
      meta: { tokens: result.tokens, costUsd: result.costUsd },
    });
    return result.output;
  }

  private async runToolNode(
    ctx: RunContext,
    control: ExecutorControl,
    node: ToolNode,
  ): Promise<unknown> {
    const log = this.options.log;
    await this.authorizeStep(ctx, control, node.id, node.kind, {
      toolId: node.toolDefinitionId,
      requestedLevel: node.requiredExecutionLevel ?? node.executionLevel,
      risk: node.risk,
    });
    const toolRunId = this.ids.toolRunId(`${ctx.runId}:${node.id}`);
    await log.emit('tool.started', {
      nodeId: node.id,
      toolRunId,
      meta: { toolId: node.toolDefinitionId, toolVersionId: node.toolVersionId },
    });
    const input = this.gatherInputs(node.id);
    const result = await this.runWithRetry(
      ctx,
      control,
      node,
      (_attemptIndex, signal) => this.options.activities.invokeTool(ctx, node, input, signal),
      'tool',
      toolRunId,
    );
    await log.emit('tool.completed', {
      nodeId: node.id,
      toolRunId,
      meta: { tokens: result.tokens, costUsd: result.costUsd },
    });
    return result.output;
  }

  private async authorizeStep(
    ctx: RunContext,
    control: ExecutorControl,
    nodeId: string,
    nodeKind: string,
    request: {
      agentId?: string;
      toolId?: string;
      requestedLevel?: ExecutionLevel;
      risk?: RiskClassification;
    },
  ): Promise<void> {
    const decision: PolicyDecision = await this.options.policy.authorize({
      organizationId: ctx.organizationId,
      nodeId,
      nodeKind,
      agentId: request.agentId,
      toolId: request.toolId,
      requestedLevel: request.requestedLevel,
      risk: request.risk,
    });
    if (decision.requiresApproval) {
      const scope = request.toolId ?? request.agentId ?? nodeKind;
      await this.runApprovalFlow(ctx, control, {
        nodeId,
        summary: `Policy requires approval for ${nodeKind} "${scope}"`,
        allowedOperations: [scope],
        requiredRole: 'reviewer',
        requiredApprovals: 1,
        expiryMinutes: 0,
      });
    }
  }

  // -- retry wrapper -------------------------------------------------------

  private async runWithRetry(
    ctx: RunContext,
    control: ExecutorControl,
    node: WorkflowNode,
    attempt: (attemptIndex: number, signal: AbortSignal) => Promise<ActivityOutput>,
    label: 'agent' | 'tool',
    runId: AgentRunId | ToolRunId,
  ): Promise<ActivityOutput> {
    const log = this.options.log;
    const scope = this.retryScope;
    const maxRetries = scope
      ? scope.maxAttempts - 1
      : node.retryable === false
        ? 0
        : (node.maxRetries ?? 0);
    const initialDelayMs = scope?.initialDelayMs ?? 100;
    const backoffFactor = scope?.backoffFactor ?? 2;
    const backoff = scope?.backoff ?? 'exponential';

    let attemptIndex = 0;
    for (;;) {
      try {
        const result = await attempt(attemptIndex, control.signal());
        await this.charge(ctx, result);
        if (result.error) {
          throw new NodeExecutionFailure(result.error.code, result.error.message, node.id, {
            errorClass: result.error.errorClass,
            retryable: result.error.retryable,
          });
        }
        return result;
      } catch (error) {
        if (error instanceof RunCancelledError || control.isCancelled()) throw error;
        if (error instanceof BudgetExceededError || error instanceof PolicyViolationError) throw error;
        const failure = {
          ...this.describeError(error),
          // Raw failures are classified by what failed, not generically.
          code:
            error instanceof NodeExecutionFailure || error instanceof WorkflowGraphError
              ? this.describeError(error).code
              : label === 'tool'
                ? 'WEFT-TOOL-003'
                : 'WEFT-AGENT-001',
        };
        if (label === 'tool') {
          await log.emit('tool.failed', {
            nodeId: node.id,
            toolRunId: runId,
            meta: { attempt: attemptIndex, ...failure },
          });
        } else {
          await log.emit('agent.failed', {
            nodeId: node.id,
            agentRunId: runId,
            meta: { attempt: attemptIndex, ...failure },
          });
        }
        if (attemptIndex >= maxRetries) {
          throw new NodeExecutionFailure(failure.code, failure.message, node.id, {
            errorClass: failure.errorClass,
            retryable: false,
          });
        }
        const waitMs =
          backoff === 'fixed'
            ? initialDelayMs
            : initialDelayMs * Math.pow(backoffFactor, attemptIndex);
        this.state = 'retrying';
        if (label === 'tool') {
          await log.emit('tool.retry', {
            nodeId: node.id,
            toolRunId: runId,
            meta: { nextAttempt: attemptIndex + 1, delayMs: waitMs },
          });
        } else {
          await log.emit('agent.progress', {
            nodeId: node.id,
            agentRunId: runId,
            meta: { retrying: true, nextAttempt: attemptIndex + 1, delayMs: waitMs },
          });
        }
        await this.options.activities.waitDelay(ctx, waitMs, control.signal());
        this.state = 'running';
        attemptIndex += 1;
      }
    }
  }

  // -- gates ---------------------------------------------------------------

  private async runVerificationGate(
    ctx: RunContext,
    control: ExecutorControl,
    node: VerificationGateNode,
  ): Promise<unknown> {
    await this.authorizeStep(ctx, control, node.id, node.kind, {
      agentId: node.verifierAgentId,
      requestedLevel: node.executionLevel ?? 'observe',
      risk: node.risk,
    });
    const payload = this.gatherInputs(node.id);
    const outcome = await this.options.activities.verifyOutput(ctx, node, payload, control.signal());
    await this.charge(ctx, { costUsd: outcome.costUsd ?? 0, tokens: outcome.tokens ?? 0 });
    if (outcome.passed) {
      return { verified: true, findings: outcome.findings };
    }
    const reason = outcome.findings.join('; ') || 'criteria not met';
    if (node.onFailure === 'route_to_exception') {
      throw new NodeExecutionFailure(
        'WEFT-AGENT-002',
        `Verification failed at ${node.name}: ${reason}; routed to exception handler`,
        node.id,
        { errorClass: 'verification_failed' },
      );
    }
    if (node.onFailure === 'request_approval') {
      await this.runApprovalFlow(ctx, control, {
        nodeId: node.id,
        summary: `Verification failed at "${node.name}": ${reason}`,
        allowedOperations: [node.verifierAgentId],
        requiredRole: 'reviewer',
        requiredApprovals: 1,
        expiryMinutes: 0,
      });
      return { verified: false, acceptedByApproval: true, findings: outcome.findings };
    }
    throw new NodeExecutionFailure(
      'WEFT-AGENT-002',
      `Verification failed at ${node.name}: ${reason}`,
      node.id,
      { errorClass: 'verification_failed' },
    );
  }

  private async runApprovalGate(
    ctx: RunContext,
    control: ExecutorControl,
    node: ApprovalGateNode,
  ): Promise<unknown> {
    const outcome = await this.runApprovalFlow(ctx, control, {
      nodeId: node.id,
      summary: `Approval gate "${node.name}"`,
      allowedOperations: node.allowedOperations,
      requiredRole: node.requiredRole,
      requiredApprovals: node.requiredApprovals,
      expiryMinutes: node.expiryMinutes,
    });
    return { approved: true, approvals: outcome.approvals.length };
  }

  private async runApprovalFlow(
    ctx: RunContext,
    control: ExecutorControl,
    spec: {
      nodeId: string;
      summary: string;
      allowedOperations: string[];
      requiredRole: string;
      requiredApprovals: number;
      expiryMinutes: number;
    },
  ): Promise<ApprovalOutcome> {
    const log = this.options.log;
    const graph = this.options.graph;
    const fingerprint = fingerprintOperation([
      JSON.stringify({
        workflowVersionId: graph.id,
        contentHash: graph.contentHash,
        nodeId: spec.nodeId,
        allowedOperations: spec.allowedOperations,
        summary: spec.summary,
      }),
    ]);
    const approvalId = this.ids.approvalId(`${ctx.runId}:${spec.nodeId}:${fingerprint}`);
    await log.emit('approval.requested', {
      nodeId: spec.nodeId,
      meta: {
        approvalId,
        fingerprint,
        summary: spec.summary,
        requiredRole: spec.requiredRole,
        requiredApprovals: spec.requiredApprovals,
        allowedOperations: spec.allowedOperations,
      },
    });
    const previousState = this.state;
    this.state = 'waiting_for_approval';
    let outcome: ApprovalOutcome;
    try {
      const request: ApprovalRequestSpec = {
        approvalId,
        nodeId: spec.nodeId,
        summary: spec.summary,
        requiredRole: spec.requiredRole,
        requiredApprovals: spec.requiredApprovals,
        allowedOperations: spec.allowedOperations,
        fingerprint,
        expiryMs: Math.max(0, spec.expiryMinutes * 60_000),
      };
      outcome = await this.options.activities.waitForApproval(ctx, request, control.signal());
    } finally {
      this.state = previousState === 'waiting_for_approval' ? 'running' : previousState;
    }
    await log.emit('approval.completed', {
      nodeId: spec.nodeId,
      meta: { approvalId, decision: outcome.decision },
    });
    if (outcome.decision === 'rejected') {
      throw new ApprovalRejectedError(`Approval rejected at node ${spec.nodeId}`, spec.nodeId);
    }
    if (outcome.decision === 'expired') {
      throw new ApprovalExpiredError(`Approval expired at node ${spec.nodeId}`, spec.nodeId);
    }
    return outcome;
  }

  private pruneBranches(node: ConditionNode, branch: boolean): void {
    pruneConditionEdges(this.schedule, this.frontier, node, branch);
    markSkippedNodes(this.schedule, this.frontier);
  }

  // -- budget --------------------------------------------------------------

  private async charge(ctx: RunContext, result: { costUsd: number; tokens: number }): Promise<void> {
    this.costUsd += result.costUsd;
    this.tokens += result.tokens;
    const budget = ctx.budget;
    if (budget.maxCostUsd <= 0) return;
    const percent = (this.costUsd / budget.maxCostUsd) * 100;
    if (!this.budgetWarned && percent >= budget.warnAtPercent) {
      this.budgetWarned = true;
      await this.options.log.emit('budget.warning', {
        meta: { costUsd: this.costUsd, maxCostUsd: budget.maxCostUsd, percent: Math.round(percent) },
      });
    }
    if (this.costUsd > budget.maxCostUsd || this.tokens > budget.maxTokens) {
      await this.options.log.emit('budget.exceeded', {
        meta: {
          costUsd: this.costUsd,
          tokens: this.tokens,
          maxCostUsd: budget.maxCostUsd,
          maxTokens: budget.maxTokens,
        },
      });
      throw new BudgetExceededError(
        `Run budget exceeded: $${this.costUsd.toFixed(4)} / $${budget.maxCostUsd} or ${this.tokens} tokens / ${budget.maxTokens}`,
      );
    }
  }

  // -- exception routing ---------------------------------------------------

  private findHandler(failedNodeId: string, failedKind: string): ExceptionHandlerNode | undefined {
    for (const id of this.schedule.order) {
      const node = this.schedule.byId.get(id)!;
      if (node.kind !== 'exception_handler') continue;
      const directEdge = (this.schedule.outgoing.get(failedNodeId) ?? []).some(
        (edge) => edge.targetId === id && edge.type === 'error',
      );
      if (directEdge) return node;
    }
    for (const id of this.schedule.order) {
      const node = this.schedule.byId.get(id)!;
      if (node.kind === 'exception_handler' && node.handlesKinds.includes(failedKind as never)) {
        return node;
      }
    }
    return undefined;
  }

  private async maybeRouteException(
    ctx: RunContext,
    control: ExecutorControl,
    failedNode: WorkflowNode,
    error: unknown,
  ): Promise<boolean> {
    if (error instanceof PolicyViolationError) return false;
    if (error instanceof BudgetExceededError) return false;
    if (error instanceof WorkflowGraphError) return false;
    if (error instanceof ApprovalRejectedError) return false;
    if (error instanceof ApprovalExpiredError) return false;
    if (control.isCancelled()) return false;

    const handler = this.findHandler(failedNode.id, failedNode.kind);
    if (!handler) return false;
    const routeKey = `${failedNode.id}:${handler.id}`;
    if (this.routedOnce.has(routeKey)) return false;
    this.routedOnce.add(routeKey);

    const log = this.options.log;
    await log.emit('node.entered', {
      nodeId: handler.id,
      meta: {
        handling: failedNode.id,
        action: handler.action,
        error: this.describeError(error).message,
      },
    });

    if (handler.action === 'abort') {
      await log.emit('node.exited', { nodeId: handler.id, meta: { action: 'abort' } });
      return false;
    }

    if (handler.action === 'notify') {
      this.frontier.completed.set(failedNode.id, {
        status: 'completed',
        output: { handledBy: handler.id, error: this.describeError(error).message },
        handledFailure: true,
      });
      await log.emit('node.exited', { nodeId: handler.id, meta: { action: 'notify' } });
      return true;
    }

    if (handler.action === 'fallback') {
      if (!handler.fallbackNodeId) {
        await log.emit('node.exited', {
          nodeId: handler.id,
          meta: { action: 'fallback', error: 'no fallbackNodeId' },
        });
        return false;
      }
      const fallback = this.schedule.byId.get(handler.fallbackNodeId as string);
      if (!fallback) return false;
      await log.emit('node.entered', {
        nodeId: fallback.id,
        meta: { kind: fallback.kind, substitutedFor: failedNode.id },
      });
      try {
        const output = await this.runNodeKind(ctx, control, fallback);
        this.frontier.completed.set(fallback.id, { status: 'completed', output });
        this.frontier.completed.set(failedNode.id, {
          status: 'completed',
          output,
          handledFailure: true,
        });
        await log.emit('node.exited', { nodeId: fallback.id, meta: {} });
        await log.emit('node.exited', { nodeId: handler.id, meta: { action: 'fallback' } });
        return true;
      } catch (fallbackError) {
        await log.emit('node.exited', {
          nodeId: handler.id,
          meta: { action: 'fallback', failed: true },
        });
        throw fallbackError;
      }
    }

    // action === 'retry': one more, handler-supervised pass at the failed node
    this.frontier.completed.delete(failedNode.id);
    try {
      const output = await this.runNodeKind(ctx, control, failedNode);
      this.frontier.completed.set(failedNode.id, {
        status: 'completed',
        output,
        handledFailure: true,
      });
      await log.emit('node.exited', { nodeId: failedNode.id, meta: { recoveredBy: handler.id } });
      await log.emit('node.exited', { nodeId: handler.id, meta: { action: 'retry' } });
      return true;
    } catch (retryError) {
      await log.emit('node.exited', { nodeId: handler.id, meta: { action: 'retry', failed: true } });
      throw retryError;
    }
  }

  // -- inputs / scope ------------------------------------------------------

  private gatherInputs(nodeId: string): unknown {
    const edges = this.schedule.incoming.get(nodeId) ?? [];
    const acc: Record<string, unknown> = {};
    for (const edge of edges) {
      const sourceOutcome = this.frontier.completed.get(edge.sourceId);
      if (!sourceOutcome || sourceOutcome.status !== 'completed') continue;
      const value = applyEdgeTransform(edge, sourceOutcome.output);
      if (value !== null && typeof value === 'object' && !Array.isArray(value) && edge.type !== 'error') {
        Object.assign(acc, value as Record<string, unknown>);
      }
      acc[edge.targetPort] = value;
    }
    return acc;
  }

  private conditionVariables(): Record<string, unknown> {
    const variables: Record<string, unknown> = { inputs: this.ctxInputs };
    for (const [nodeId, outcome] of this.frontier.completed) {
      if (outcome.status === 'completed') variables[nodeId as string] = outcome.output;
    }
    return variables;
  }

  // -- checkpoints ---------------------------------------------------------

  private async saveCheckpoint(ctx: RunContext, node: WorkflowNode): Promise<void> {
    const completedOutputs: Record<string, unknown> = {};
    for (const [nodeId, outcome] of this.frontier.completed) {
      if (outcome.status === 'completed') completedOutputs[nodeId as string] = outcome.output;
    }
    const checkpoint = {
      id: this.ids.checkpointId(`${ctx.runId}:${node.id}`),
      runId: ctx.runId,
      workflowVersionId: this.options.graph.id,
      name: node.name,
      nodeId: node.id,
      state: this.state,
      capturedAt: new Date().toISOString(),
      sequence: this.options.log.lastSequence,
      completedOutputs,
      inputs: this.ctxInputs,
      costUsd: this.costUsd,
      tokens: this.tokens,
    };
    await this.options.checkpoints.save(checkpoint);
    if (this.options.activities.saveCheckpoint) {
      await this.options.activities.saveCheckpoint(ctx, checkpoint);
    }
  }

  // -- finalization --------------------------------------------------------

  private async finalizeSuccess(ctx: RunContext): Promise<RunResult> {
    const log = this.options.log;
    const outcome = this.finalOutcome ?? 'success';
    const outputs =
      Object.keys(this.finalOutputs).length > 0 ? this.finalOutputs : this.latestCompletedOutputs();
    const persisted = await this.options.activities.persistPayload(
      ctx,
      { kind: 'end', name: 'final-result', outcome } as WorkflowNode,
      outputs,
    );
    await log.emit('payload.created', {
      payloadRef: persisted.payloadRef,
      meta: { byteSize: JSON.stringify(outputs).length },
    });
    const traceId = this.ids.traceId(`${ctx.runId}:completed`);
    await log.emit('trace.created', { meta: { traceId, status: 'completed' } });
    await log.emit('run.completed', {
      meta: { outcome, costUsd: this.costUsd, tokens: this.tokens, payloadRef: persisted.payloadRef },
    });
    this.state = 'completed';
    this.result = {
      runId: ctx.runId,
      state: 'completed',
      outcome,
      outputs,
      costUsd: this.costUsd,
      tokens: this.tokens,
      payloadRef: persisted.payloadRef,
    };
    return this.result;
  }

  private latestCompletedOutputs(): Record<string, unknown> {
    const completed = [...this.frontier.completed.values()].filter(
      (outcome: NodeOutcome) => outcome.status === 'completed' && outcome.output !== undefined,
    );
    const last = completed.at(-1);
    return last?.output !== undefined ? { result: last.output } : {};
  }

  private async finalizeTerminal(
    ctx: RunContext,
    state: 'failed' | 'cancelled' | 'expired',
    error?: { code: string; message: string; nodeId?: string },
  ): Promise<RunResult> {
    const log = this.options.log;
    this.state = state;
    const traceId = this.ids.traceId(`${ctx.runId}:${state}`);
    await log.emit('trace.created', { meta: { traceId, status: state } });
    const eventType =
      state === 'failed' ? 'run.failed' : state === 'cancelled' ? 'run.cancelled' : 'run.expired';
    await log.emit(eventType, {
      meta: { ...(error ?? {}), costUsd: this.costUsd, tokens: this.tokens },
    });
    this.result = {
      runId: ctx.runId,
      state,
      outputs: {},
      costUsd: this.costUsd,
      tokens: this.tokens,
      error,
    };
    return this.result;
  }

  private describeError(error: unknown): {
    code: string;
    message: string;
    nodeId?: string;
    errorClass?: string;
  } {
    if (error instanceof NodeExecutionFailure) {
      return { code: error.code, message: error.message, nodeId: error.nodeId, errorClass: error.errorClass };
    }
    if (error instanceof PolicyViolationError) {
      return { code: error.code, message: error.message, nodeId: error.nodeId };
    }
    if (error instanceof WorkflowGraphError) {
      return { code: error.code, message: error.message };
    }
    if (error instanceof BudgetExceededError) {
      return { code: error.code, message: error.message };
    }
    if (error instanceof Error) {
      return { code: 'WEFT-AGENT-001', message: error.message };
    }
    return { code: 'WEFT-AGENT-001', message: String(error) };
  }
}

export { RunEventLog };
export type { ApprovalDecision, NodeOutcome, Schedule, WorkflowVersion };
