/**
 * InMemoryWorkflowRunner — local development and test runner.
 *
 * It executes the same `GraphExecutor` the Temporal workflow executes, so the
 * observable event stream, checkpoints and control semantics are identical.
 * Non-determinism is confined to the injected `ActivityPort` and the runner's
 * pause/cancel/approval resolvers.
 */

import type { OrganizationId, WorkflowVersion, WorkflowRunId, RunState } from '@weft/shared-types';
import { startRunSchema } from '@weft/validation-schemas';
import type {
  ApprovalOutcome,
  ApprovalRequestSpec,
  CheckpointStore,
  ControlAction,
  ExecutorControl,
  RunContext,
  RunHandle,
  RunResult,
  RunStateSnapshot,
  StartRunRequest,
  StepRequest,
  WorkflowCheckpoint,
  WorkflowRunner,
} from './types.js';
import type { ActivityPort } from './types.js';
import { RunEventLog, syntheticEventId } from './events/event-log.js';
import type { EventSink } from './events/event-log.js';
import { PolicyGuard, defaultPolicySnapshot } from './policy/policy-guard.js';
import type { PolicySnapshot } from './types.js';
import { InMemoryCheckpointStore } from './checkpoints/checkpoint-store.js';
import { newWorkflowRunId, newCorrelationId } from './ids.js';
import { GraphExecutor } from './graph/executor.js';
import type { ExecutorOptions } from './graph/executor.js';

// ---------------------------------------------------------------------------
// Approval plumbing
// ---------------------------------------------------------------------------

interface PendingApproval {
  resolve: (outcome: ApprovalOutcome) => void;
  fingerprint: string;
  nodeId: string;
}

export class PendingApprovalRegistry {
  private readonly pending = new Map<string, PendingApproval>();

  create(key: string, nodeId: string, fingerprint: string, expiryMs: number): Promise<ApprovalOutcome> {
    return new Promise<ApprovalOutcome>((resolve) => {
      this.pending.set(key, { resolve, fingerprint, nodeId });
      if (expiryMs > 0) {
        const timer = setTimeout(() => {
          const entry = this.pending.get(key);
          if (entry) {
            this.pending.delete(key);
            entry.resolve({ decision: 'expired', approvals: [] });
          }
        }, expiryMs);
        if (typeof timer === 'object' && 'unref' in timer) timer.unref();
      }
    });
  }

  decide(
    key: string,
    decision: 'approved' | 'rejected',
    approver: { id: string; role: string; fingerprint?: string; note?: string },
  ): { accepted: boolean; reason?: 'fingerprint_mismatch' | 'not_pending' } {
    const entry = this.pending.get(key);
    if (!entry) return { accepted: false, reason: 'not_pending' };
    if (approver.fingerprint !== undefined && approver.fingerprint !== entry.fingerprint) {
      // Fingerprint mismatch is explicit (never a silent false-wait); the
      // pending entry stays so a correct decision can still land.
      return { accepted: false, reason: 'fingerprint_mismatch' };
    }
    this.pending.delete(key);
    entry.resolve({
      decision,
      approvals: [
        {
          approverId: approver.id,
          approverRole: approver.role,
          decision,
          at: new Date().toISOString(),
          note: approver.note,
          operationFingerprint: approver.fingerprint ?? entry.fingerprint,
        },
      ],
    });
    return { accepted: true };
  }

  pendingKeys(): string[] {
    return [...this.pending.keys()];
  }
}

/**
 * Wraps a host-provided `ActivityPort` so approvals resolve through the registry.
 * The optional `onApprovalRequested` hook fires before the wait begins so hosts
 * can persist an approval row (core-api does); the registry remains the wakeup.
 */
export function withInMemoryApprovals(
  activities: ActivityPort,
  registry: PendingApprovalRegistry,
  onApprovalRequested?: (ctx: RunContext, request: ApprovalRequestSpec) => Promise<void>,
): ActivityPort {
  return {
    invokeAgent: (ctx, node, input, signal) => activities.invokeAgent(ctx, node, input, signal),
    invokeTool: (ctx, node, input, signal) => activities.invokeTool(ctx, node, input, signal),
    verifyOutput: (ctx, node, payload, signal) => activities.verifyOutput(ctx, node, payload, signal),
    waitForApproval: async (ctx, request, signal) => {
      if (onApprovalRequested) await onApprovalRequested(ctx, request);
      const key = `${ctx.runId}:${request.nodeId}:${request.fingerprint}`;
      const promise = registry.create(key, request.nodeId, request.fingerprint, request.expiryMs);
      return new Promise<ApprovalOutcome>((resolve) => {
        let settled = false;
        const onAbort = () => {
          if (!settled) {
            settled = true;
            resolve({ decision: 'expired', approvals: [] });
          }
        };
        if (signal.aborted) {
          onAbort();
        } else {
          signal.addEventListener('abort', onAbort, { once: true });
        }
        promise.then((outcome) => {
          if (!settled) {
            settled = true;
            signal.removeEventListener('abort', onAbort);
            resolve(outcome);
          }
        });
      });
    },
    waitDelay: (ctx, ms, signal) => activities.waitDelay(ctx, ms, signal),
    persistPayload: (ctx, node, value) => activities.persistPayload(ctx, node, value),
    recordEvent: (ctx, envelope) => activities.recordEvent(ctx, envelope),
    ...(activities.saveCheckpoint
      ? { saveCheckpoint: (ctx: RunContext, checkpoint: WorkflowCheckpoint) => activities.saveCheckpoint!(ctx, checkpoint) }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Control plane
// ---------------------------------------------------------------------------

class InMemoryRunControl implements ExecutorControl {
  private paused = false;
  private cancelled = false;
  private readonly pauseWaiters: Array<() => void> = [];
  private readonly controller = new AbortController();

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    const waiters = this.pauseWaiters.splice(0, this.pauseWaiters.length);
    for (const waiter of waiters) waiter();
  }

  cancel(): void {
    if (this.cancelled) return;
    this.cancelled = true;
    this.controller.abort();
    this.resume(); // unblock anything waiting on pause
  }

  isCancelled(): boolean {
    return this.cancelled;
  }

  isPaused(): boolean {
    return this.paused;
  }

  async waitWhilePaused(): Promise<void> {
    if (!this.paused) return;
    await new Promise<void>((resolve) => this.pauseWaiters.push(resolve));
  }

  signal(): AbortSignal {
    return this.controller.signal;
  }
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

interface RunRecord {
  runId: WorkflowRunId;
  organizationId: OrganizationId;
  version: WorkflowVersion;
  log: RunEventLog;
  control: InMemoryRunControl;
  executor: GraphExecutor;
  state: RunState;
  result?: RunResult;
}

export interface InMemoryRunnerOptions {
  /** Resolves a published workflow version by id (from core-api or a fixture). */
  loadWorkflowVersion(workflowVersionId: string): Promise<WorkflowVersion>;
  activities: ActivityPort;
  /** Fired before an approval wait begins (host persists the approval row). */
  onApprovalRequested?: (ctx: RunContext, request: ApprovalRequestSpec) => Promise<void>;
  /** A `PolicyGuard` or a snapshot provider (called with the step request). */
  policy?: PolicyGuard | ((request: StepRequest) => PolicySnapshot | Promise<PolicySnapshot>);
  checkpoints?: CheckpointStore;
  /** Durable event sink (e.g. the realtime gateway's EventStore). */
  eventSink?: EventSink;
  /** Deterministic event ids are only needed inside workflows; defaults are random. */
  eventIdFactory?: (sequence: number) => string;
}

export class InMemoryWorkflowRunner implements WorkflowRunner {
  private readonly runs = new Map<string, RunRecord>();
  private readonly approvals = new PendingApprovalRegistry();
  private readonly checkpoints: CheckpointStore;
  private readonly activities: ActivityPort;
  private readonly policy: PolicyGuard;
  private readonly options: InMemoryRunnerOptions;

  constructor(options: InMemoryRunnerOptions) {
    this.options = options;
    this.checkpoints = options.checkpoints ?? new InMemoryCheckpointStore();
    this.activities = withInMemoryApprovals(options.activities, this.approvals, options.onApprovalRequested);
    this.policy =
      options.policy instanceof PolicyGuard
        ? options.policy
        : new PolicyGuard(options.policy ?? (() => defaultPolicySnapshot()));
  }

  async start(rawRequest: StartRunRequest): Promise<RunHandle> {
    const request = startRunSchema.parse({
      workflowVersionId: rawRequest.workflowVersionId,
      missionId: rawRequest.missionId,
      mode: rawRequest.mode,
      inputs: rawRequest.inputs,
      idempotencyKey: rawRequest.idempotencyKey,
    });
    const version = await this.options.loadWorkflowVersion(request.workflowVersionId);
    if (version.status !== 'published') {
      throw new Error(`WEFT-GRAPH-003: workflow version ${version.id} is not published`);
    }

    const runId = (rawRequest.runId ?? newWorkflowRunId()) as WorkflowRunId;
    const correlationId = rawRequest.correlationId ?? newCorrelationId();
    const log = new RunEventLog(
      {
        organizationId: rawRequest.organizationId,
        workspaceId: rawRequest.workspaceId,
        workflowId: version.definitionId,
        workflowVersionId: version.id,
        runId,
        correlationId,
      },
      this.options.eventSink,
      this.options.eventIdFactory ?? syntheticEventId,
      rawRequest.initialSequence ?? 0,
    );

    await log.emit('run.created', {
      meta: {
        mode: request.mode,
        branchedFromRunId: rawRequest.branchedFromRunId,
        branchedFromCheckpointId: rawRequest.branchedFromCheckpointId,
        idempotencyKey: request.idempotencyKey,
      },
    });

    const control = new InMemoryRunControl();
    const executor = new GraphExecutor({
      graph: version,
      activities: this.activities,
      policy: this.policy,
      checkpoints: this.checkpoints,
      log,
      seedCompletedOutputs: rawRequest.seedCompletedOutputs,
    } satisfies ExecutorOptions);

    const ctx = {
      runId,
      organizationId: rawRequest.organizationId,
      workspaceId: rawRequest.workspaceId,
      missionId: rawRequest.missionId,
      workflowVersionId: version.id,
      workflowDefinitionId: version.definitionId,
      correlationId,
      mode: request.mode,
      createdBy: rawRequest.createdBy,
      inputs: rawRequest.inputs,
      budget: {
        maxCostUsd: rawRequest.budget?.maxCostUsd ?? 25,
        warnAtPercent: rawRequest.budget?.warnAtPercent ?? 80,
        maxTokens: rawRequest.budget?.maxTokens ?? 1_000_000,
      },
    };

    const record: RunRecord = {
      runId,
      organizationId: rawRequest.organizationId,
      version,
      log,
      control,
      executor,
      state: 'queued',
    };
    this.runs.set(runId, record);
    record.state = 'initializing';

    const resultPromise = executor
      .run(ctx, control)
      .then((result) => {
        record.state = result.state;
        record.result = result;
        return result;
      })
      .catch((error: unknown) => {
        record.state = 'failed';
        record.result = {
          runId,
          state: 'failed',
          outputs: {},
          costUsd: 0,
          tokens: 0,
          error: {
            code: 'WEFT-PLATFORM-001',
            message: error instanceof Error ? error.message : String(error),
          },
        };
        return record.result;
      });

    return {
      runId,
      result: resultPromise,
      snapshot: () => this.getState(runId)!,
    };
  }

  async control(
    runId: string,
    action: ControlAction,
    options?: { checkpointId?: string; reason?: string },
  ): Promise<RunStateSnapshot> {
    const record = this.runs.get(runId);
    if (!record) throw new Error(`WEFT-RUN-001: unknown run ${runId}`);
    switch (action) {
      case 'pause':
        record.control.pause();
        if (record.state !== 'completed') record.state = 'paused';
        break;
      case 'resume':
        record.control.resume();
        if (record.state === 'paused') record.state = 'running';
        break;
      case 'cancel':
        record.control.cancel();
        break;
      case 'retry_from_checkpoint': {
        if (!options?.checkpointId) {
          throw new Error('WEFT-GRAPH-002: retry_from_checkpoint requires a checkpointId');
        }
        await this.branchFromCheckpoint(runId, options.checkpointId);
        break;
      }
    }
    return this.getState(runId)!;
  }

  getState(runId: string): RunStateSnapshot | undefined {
    const record = this.runs.get(runId);
    if (!record) return undefined;
    if (record.result) {
      return {
        runId: record.runId,
        state: record.result.state,
        sequence: record.log.lastSequence,
        currentNodeIds: [],
        costUsd: record.result.costUsd,
        tokens: record.result.tokens,
        result: record.result,
      };
    }
    const executorSnapshot = record.executor.getSnapshot();
    const state: RunState =
      record.control.isPaused() && executorSnapshot.state !== 'waiting_for_approval'
        ? 'paused'
        : executorSnapshot.state === 'initializing'
          ? record.state
          : executorSnapshot.state;
    return {
      runId: record.runId,
      state,
      sequence: record.log.lastSequence,
      currentNodeIds: executorSnapshot.currentNodeIds,
      costUsd: record.executor.totalCostUsd,
      tokens: record.executor.totalTokens,
    };
  }

  /** Decides a pending approval created by an approval gate or policy check. */
  decideApproval(
    runId: string,
    nodeId: string,
    decision: 'approved' | 'rejected',
    approver: { id: string; role: string; fingerprint?: string; note?: string },
  ): boolean {
    const record = this.runs.get(runId);
    if (!record) return false;
    const candidates = this.approvals
      .pendingKeys()
      .filter((key) => key.startsWith(`${runId}:${nodeId}:`));
    for (const key of candidates) {
      const result = this.approvals.decide(key, decision, approver);
      if (result.accepted) return true;
      if (result.reason === 'fingerprint_mismatch') {
        throw new Error(
          `WEFT-POLICY-001: approval fingerprint mismatch for run ${runId} node ${nodeId}`,
        );
      }
    }
    return false;
  }

  /**
   * Branching always creates a NEW run id. The source run is cancelled and
   * the new run continues from the checkpoint with the captured node outputs
   * pre-completed.
   */
  async branchFromCheckpoint(runId: string, checkpointId: string): Promise<RunHandle> {
    const record = this.runs.get(runId);
    if (!record) throw new Error(`WEFT-RUN-001: unknown run ${runId}`);
    const checkpoint = await this.checkpoints.get(checkpointId);
    if (!checkpoint) throw new Error(`WEFT-GRAPH-002: checkpoint ${checkpointId} not found`);

    record.control.cancel();
    if (!record.result) {
      await record.log.emit('run.cancelled', {
        meta: { reason: 'branched_from_checkpoint', checkpointId },
      });
    }

    const request: StartRunRequest = {
      workflowVersionId: record.version.id,
      organizationId: record.organizationId,
      workspaceId: record.version.workspaceId,
      mode: 'prepared',
      inputs: checkpoint.inputs,
      createdBy: 'workflow-engine:branch',
      seedCompletedOutputs: checkpoint.completedOutputs,
      branchedFromRunId: record.runId,
      branchedFromCheckpointId: checkpoint.id,
    };
    return this.start(request);
  }

  eventLog(runId: string): RunEventLog | undefined {
    return this.runs.get(runId)?.log;
  }
}
