import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { EventEnvelope } from '@weft/event-protocol';
import type { RunState } from '@weft/shared-types';
import { createHash } from 'node:crypto';
import { startRunSchema, controlRunSchema } from '@weft/validation-schemas';
import { ACTIVE_RUN_STATES, TERMINAL_RUN_STATES, isTerminalRunState } from '@weft/shared-types';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { redactSecrets } from '../../common/logger';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { AuthorizationService } from '../policies/authorization.service';
import { WorkflowsService } from '../workflows/workflows.service';
import { RunsRepository,
  WorkflowRunRecord,
  type AgentRunRecord,
  type CheckpointRecord,
  type PayloadRecord,
  type ToolRunRecord,
} from './runs.repository';
import { RunEventStore } from './run-event-store';
import { WORKFLOW_RUNNER } from './runner.token';
import type { RunHandle, WorkflowRunner } from '@weft/workflow-engine';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { WorkflowCheckpoint } from '@weft/workflow-engine';

type StartRunInput = z.infer<typeof startRunSchema>;
type ControlRunInput = z.infer<typeof controlRunSchema>;

const RUN_MODE_EXECUTION_LEVEL = {
  simulation: 'observe',
  prepared: 'prepare',
  authorized: 'execute',
} as const;

export const emptyCost = () => ({
  totalCostUsd: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  byAgent: {},
  pricingConfigVersion: '',
});

@Injectable()
export class RunsService {
  private readonly handles = new Map<string, RunHandle>();

  constructor(
    private readonly repository: RunsRepository,
    private readonly events: RunEventStore,
    private readonly authorization: AuthorizationService,
    private readonly workflows: WorkflowsService,
    private readonly audit: AuditService,
    @Inject(WORKFLOW_RUNNER) private readonly runner: WorkflowRunner,
    @Inject(STORE) private readonly store: TenantStore,
  ) {}

  /**
   * Starts a run. Idempotent through the interceptor (key from the body or
   * header); the policy engine is the only path through which a run may start.
   */
  async start(
    tenant: { organizationId: string; userId: string },
    input: StartRunInput,
    correlationId: string,
  ): Promise<WorkflowRunRecord> {
    const version = await this.workflows.getVersion(tenant.organizationId, input.workflowVersionId);
    if (version.status !== 'published') {
      throw WeftException.conflict(
        'Only published workflow versions can start runs',
        'WEFT-GRAPH-003',
        { status: version.status },
        'Publish the workflow version first',
      );
    }

    const decision = await this.authorization.authorize({
      organizationId: tenant.organizationId,
      requestedExecutionLevel: RUN_MODE_EXECUTION_LEVEL[input.mode],
      runMode: input.mode,
    });
    if (!decision.allowed) {
      throw WeftException.policyBlocked(decision.reason);
    }

    const now = new Date().toISOString();
    const runId = `run_${ulid()}`;
    const cost = emptyCost();
    const run: WorkflowRunRecord = {
      id: runId,
      organizationId: tenant.organizationId,
      workspaceId: await this.workspaceIdOf(tenant.organizationId, version.id),
      // Undefined rather than '' — Postgres FK workflow_runs_mission_id_fkey
      // rejects the empty-string sentinel (memory store tolerated it), and
      // toParams omits undefined fields so the column stays NULL.
      missionId: (input.missionId ?? undefined) as never,
      workflowVersionId: version.id,
      state: 'queued',
      mode: input.mode,
      agentRunIds: [],
      approvalIds: [],
      cost,
      createdBy: tenant.userId,
      correlationId,
      inputs: input.inputs,
      checkpoints: [],
      startedAt: now,
    };
    await this.repository.insertRun(run);

    // Payload references for the run inputs (content stored, redacted on read).
    await this.createPayloadReferences(tenant.organizationId, runId, input.inputs);

    // Trace record anchored to the run.
    await this.repository.insertTrace({
      id: `trc_${ulid()}`,
      organizationId: tenant.organizationId,
      runId,
      workflowVersionId: version.id,
      startedAt: now,
      status: 'queued',
      eventCount: 0,
      cost,
    });

    // The workflow runner owns execution (and event sequencing from
    // `run.created` onward). Approval gates pause inside the runner; the
    // old start-time approval early-return is gone.
    const policy = await this.authorization.activePolicy(tenant.organizationId);
    try {
      const handle = await this.runner.start({
        runId: runId as never,
        workflowVersionId: version.id,
        organizationId: tenant.organizationId as never,
        workspaceId: run.workspaceId,
        missionId: (input.missionId ?? undefined) as never,
        mode: input.mode,
        inputs: input.inputs,
        createdBy: tenant.userId,
        correlationId: correlationId as never,
        budget: {
          maxCostUsd: policy.budget.perRunUsd,
          warnAtPercent: 80,
          maxTokens: 1_000_000,
        },
      });
      this.handles.set(runId, handle);
      this.subscribeFinalize(runId, tenant.organizationId, handle);
    } catch (error) {
      const endedAt = new Date().toISOString();
      await this.repository.patchRun(runId, tenant.organizationId, { state: 'failed', endedAt }).catch(() => undefined);
      throw this.mapRunnerError(error);
    }

    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'run.started',
      targetType: 'run',
      targetId: runId,
      outcome: 'success',
      metadata: { workflowVersionId: version.id, mode: input.mode },
    }, correlationId);
    return (await this.repository.findRun(runId, tenant.organizationId)) ?? run;
  }

  private async createPayloadReferences(organizationId: string, runId: string, inputs: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(inputs)) {
      const serialized = JSON.stringify(value ?? null);
      const payload: PayloadRecord = {
        id: `plr_${ulid()}`,
        organizationId,
        runId,
        storageKey: `payloads/${runId}/${key}`,
        contentType: 'application/json',
        byteSize: Buffer.byteLength(serialized, 'utf8'),
        redacted: false,
        sha256: createHash('sha256').update(serialized).digest('hex'),
        createdAt: new Date().toISOString(),
        content: redactSecrets(value) as unknown,
      };
      await this.repository.insertPayload(payload);
    }
  }

  async get(organizationId: string, runId: string): Promise<WorkflowRunRecord> {
    const anyRun = await this.repository.findAnyRun(runId);
    if (!anyRun) {
      throw WeftException.notFound(`Run ${runId} not found`, 'WEFT-RUN-002');
    }
    if (anyRun.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    // Overlay the runner's live state (e.g. waiting_for_approval) when the
    // runner still manages this run; the stored record remains the durable
    // fallback after a restart.
    try {
      const snapshot = await this.runner.getState(runId);
      if (snapshot?.state) {
        return { ...anyRun, state: snapshot.state };
      }
    } catch {
      // Runner has no live record; return the stored record as-is.
    }
    return anyRun;
  }

  async list(organizationId: string, page: PageRequest & { state?: string; workflowVersionId?: string }): Promise<PageResult<WorkflowRunRecord>> {
    return this.repository.listRuns(organizationId, {
      ...page,
      filters: {
        ...(page.state ? { state: page.state } : {}),
        ...(page.workflowVersionId ? { workflowVersionId: page.workflowVersionId } : {}),
      },
    });
  }

  async control(
    tenant: { organizationId: string; userId: string },
    runId: string,
    input: ControlRunInput,
    correlationId: string,
  ): Promise<WorkflowRunRecord> {
    const run = await this.get(tenant.organizationId, runId);
    const now = new Date().toISOString();

    if (isTerminalRunState(run.state) && input.action !== 'retry_from_checkpoint') {
      throw WeftException.conflict(
        `Run ${runId} is ${run.state}; no further control transitions are possible`,
        'WEFT-RUN-001',
        { state: run.state },
      );
    }

    if (input.action === 'retry_from_checkpoint') {
      if (run.state !== 'failed' && run.state !== 'paused') {
        throw WeftException.conflict(
          `Run ${runId} can only be retried from a checkpoint in failed or paused state (is ${run.state})`,
          'WEFT-RUN-001',
        );
      }
      return this.branchFromCheckpoint(tenant, runId, input.checkpointId, correlationId);
    }

    if (input.action === 'pause') {
      if (!ACTIVE_RUN_STATES.includes(run.state) || run.state === 'paused') {
        throw WeftException.conflict(`Run ${runId} cannot be paused from state ${run.state}`, 'WEFT-RUN-001');
      }
    } else if (input.action === 'resume') {
      if (run.state !== 'paused' && run.state !== 'waiting_for_approval' && run.state !== 'waiting_for_input') {
        throw WeftException.conflict(`Run ${runId} cannot be resumed from state ${run.state}`, 'WEFT-RUN-001');
      }
    }

    // Delegate to the runner and patch state from its snapshot — the stored
    // record never invents a transition the runner did not confirm.
    let snapshotState: RunState;
    try {
      const snapshot = await this.runner.control(runId, input.action, { reason: input.reason });
      snapshotState = snapshot.state;
    } catch (error) {
      // The in-memory runner loses its registry across core-api restarts:
      // a run left waiting_for_approval then has a durable checkpoint but
      // no live record. Rehydrate it under the SAME run id from the
      // latest checkpoint (seeded outputs; the gate re-polls approvals).
      let rehydrateMessage: string | null = null;
      const rehydrated =
        input.action === 'resume'
          ? await this.rehydrateFromCheckpoint(run, correlationId).catch(async (rehydrateError) => {
              rehydrateMessage = rehydrateError instanceof Error ? rehydrateError.message : String(rehydrateError);
              await this.audit
                .append(run.organizationId, {
                  actorId: tenant.userId,
                  actorType: 'user',
                  action: 'run.rehydrate_failed',
                  targetType: 'run',
                  targetId: runId,
                  outcome: 'failure',
                  metadata: { message: rehydrateMessage },
                }, correlationId)
                .catch(() => undefined);
              return null;
            })
          : null;
      if (!rehydrated) {
        // Surface the rehydration cause: masking it as "unknown run" hid
        // real start failures behind the 409 above.
        if (rehydrateMessage !== null) {
          throw WeftException.internal(`Run rehydration failed: ${rehydrateMessage}`);
        }
        throw this.mapRunnerError(error, runId);
      }
      snapshotState = rehydrated;
    }
    const patch: Partial<WorkflowRunRecord> = { state: snapshotState };
    if (isTerminalRunState(snapshotState)) {
      patch.endedAt = now;
      patch.durationMs = run.startedAt ? Date.now() - new Date(run.startedAt).getTime() : undefined;
    }
    const updated = await this.repository.patchRun(runId, tenant.organizationId, patch);
    if (!updated) {
      throw WeftException.notFound(`Run ${runId} not found`, 'WEFT-RUN-002');
    }

    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: `run.${input.action}`,
      targetType: 'run',
      targetId: runId,
      outcome: 'success',
      metadata: { from: run.state, to: snapshotState },
    }, correlationId);
    return updated;
  }

  async listEvents(organizationId: string, runId: string, page: PageRequest): Promise<PageResult<EventEnvelope>> {
    await this.get(organizationId, runId);
    return this.events.list(organizationId, runId, page);
  }

  async listAgentRuns(organizationId: string, runId: string, page: PageRequest): Promise<PageResult<AgentRunRecord>> {
    await this.get(organizationId, runId);
    return this.repository.listAgentRunsByRun(organizationId, runId, page);
  }

  async listToolRuns(organizationId: string, runId: string, page: PageRequest): Promise<PageResult<ToolRunRecord>> {
    await this.get(organizationId, runId);
    return this.repository.listToolRunsByRun(organizationId, runId, page);
  }

  /** Fetches a run payload; redacted payloads deliver no content. */
  async getPayload(organizationId: string, runId: string, payloadId: string): Promise<PayloadRecord> {
    await this.get(organizationId, runId);
    const payload = await this.repository.findPayload(payloadId, organizationId);
    if (!payload) {
      throw WeftException.notFound(`Payload ${payloadId} not found`);
    }
    if (payload.runId && payload.runId !== runId) {
      throw WeftException.crossTenant();
    }
    if (payload.redacted) {
      return { ...payload, content: undefined };
    }
    return payload;
  }

  /** Records honest cost on the run when usage is written (never simulated). */
  async recordUsage(
    organizationId: string,
    input: { runId?: string; agentRunId?: string; provider: string; model: string; promptTokens: number; completionTokens: number; costUsd: number; pricingConfigVersion?: string },
  ): Promise<void> {
    if (!input.runId) return;
    const run = await this.repository.findRun(input.runId, organizationId);
    if (!run) return;
    const cost = {
      ...run.cost,
      ...(input.pricingConfigVersion ? { pricingConfigVersion: input.pricingConfigVersion } : {}),
      totalCostUsd: Math.round((run.cost.totalCostUsd + input.costUsd) * 10000) / 10000,
      promptTokens: run.cost.promptTokens + input.promptTokens,
      completionTokens: run.cost.completionTokens + input.completionTokens,
      totalTokens: run.cost.totalTokens + input.promptTokens + input.completionTokens,
      byAgent: input.agentRunId
        ? {
            ...run.cost.byAgent,
            [input.agentRunId]: {
              costUsd: Math.round(((run.cost.byAgent[input.agentRunId]?.costUsd ?? 0) + input.costUsd) * 10000) / 10000,
              tokens: (run.cost.byAgent[input.agentRunId]?.tokens ?? 0) + input.promptTokens + input.completionTokens,
            },
          }
        : run.cost.byAgent,
    };
    await this.repository.patchRun(input.runId, organizationId, { cost });
  }

  async checkpoints(organizationId: string, runId: string): Promise<CheckpointRecord[]> {
    const run = await this.get(organizationId, runId);
    return run.checkpoints;
  }

  /**
   * Branching creates a NEW run from a checkpoint; the original is never
   * mutated. The new run is started on the runner seeded with the
   * checkpoint's completed outputs (the engine's branch semantics);
   * `runner.control('retry_from_checkpoint')` discards the branch handle in
   * both runners as audited, so core starts the branch explicitly to own
   * finalization of the new run.
   */
  async branchFromCheckpoint(
    tenant: { organizationId: string; userId: string },
    runId: string,
    checkpointId: string | undefined,
    correlationId: string,
  ): Promise<WorkflowRunRecord> {
    const original = await this.get(tenant.organizationId, runId);
    const stored = await this.repository.findRun(runId, tenant.organizationId);
    const checkpoint = await this.resolveCheckpointData(stored ?? original, checkpointId);
    if (!checkpoint) {
      throw WeftException.notFound(
        `Checkpoint ${checkpointId ?? 'latest'} not found on run ${runId}`,
        'WEFT-RUN-002',
      );
    }
    const decision = await this.authorization.authorize({
      organizationId: tenant.organizationId,
      requestedExecutionLevel: RUN_MODE_EXECUTION_LEVEL[original.mode],
      runMode: original.mode,
    });
    if (!decision.allowed) {
      throw WeftException.policyBlocked(decision.reason);
    }
    const now = new Date().toISOString();
    const branchRunId = `run_${ulid()}`;
    const branch: WorkflowRunRecord = {
      ...original,
      id: branchRunId,
      state: 'queued',
      checkpoints: [],
      cost: emptyCost(),
      createdBy: tenant.userId,
      correlationId,
      startedAt: now,
      endedAt: undefined,
      durationMs: undefined,
      agentRunIds: [],
      approvalIds: [],
      error: undefined,
      inputs: checkpoint.inputs,
      branchedFromRunId: runId,
      branchedFromCheckpointId: checkpoint.id,
    };
    await this.repository.insertRun(branch);
    await this.createPayloadReferences(tenant.organizationId, branchRunId, branch.inputs);
    await this.repository.insertTrace({
      id: `trc_${ulid()}`,
      organizationId: tenant.organizationId,
      runId: branchRunId,
      workflowVersionId: branch.workflowVersionId,
      startedAt: now,
      status: 'queued',
      eventCount: 0,
      cost: branch.cost,
    });
    const policy = await this.authorization.activePolicy(tenant.organizationId);
    try {
      const handle = await this.runner.start({
        runId: branchRunId as never,
        workflowVersionId: branch.workflowVersionId,
        organizationId: tenant.organizationId as never,
        workspaceId: branch.workspaceId,
        missionId: (branch.missionId || undefined) as never,
        mode: branch.mode,
        inputs: checkpoint.inputs,
        createdBy: tenant.userId,
        correlationId: correlationId as never,
        seedCompletedOutputs: checkpoint.completedOutputs,
        branchedFromRunId: runId as never,
        branchedFromCheckpointId: checkpoint.id,
        budget: { maxCostUsd: policy.budget.perRunUsd, warnAtPercent: 80, maxTokens: 1_000_000 },
      });
      this.handles.set(branchRunId, handle);
      this.subscribeFinalize(branchRunId, tenant.organizationId, handle);
    } catch (error) {
      await this.repository.patchRun(branchRunId, tenant.organizationId, {
        state: 'failed',
        endedAt: new Date().toISOString(),
      }).catch(() => undefined);
      throw this.mapRunnerError(error, branchRunId);
    }
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'run.branched_from_checkpoint',
      targetType: 'run',
      targetId: branchRunId,
      outcome: 'success',
      metadata: { branchFromRunId: runId, checkpointId: checkpoint.id },
    }, correlationId);
    return (await this.repository.findRun(branchRunId, tenant.organizationId)) ?? branch;
  }

  /**
   * Re-registers an orphaned run (process restarted while it waited) from
   * its latest durable checkpoint, under the same run id. Returns the
   * runner's immediate snapshot state, or null when no checkpoint exists.
   * Note: runner.start re-emits run.created for the rehydrated execution.
   */
  private async rehydrateFromCheckpoint(run: WorkflowRunRecord, correlationId: string): Promise<RunState | null> {
    const checkpoint = await this.resolveCheckpointData(run, undefined);
    if (!checkpoint) return null;
    // Continue event numbering past BOTH the checkpoint and any events
    // emitted after it was captured (gate pause emits approval.requested
    // after the last checkpoint), or (run_id, seq) uniqueness collides.
    const existingEvents = await this.store.list<{ seq?: number }>('workflow_events', {
      organizationId: run.organizationId,
      filters: { runId: run.id },
      limit: 1000,
    });
    const initialSequence = Math.max(
      checkpoint.sequence,
      existingEvents.reduce((max, e) => Math.max(max, e.seq ?? 0), 0),
    );
    const policy = await this.authorization.activePolicy(run.organizationId);
    const handle = await this.runner.start({
      runId: run.id as never,
      workflowVersionId: run.workflowVersionId,
      organizationId: run.organizationId as never,
      workspaceId: run.workspaceId,
      missionId: (run.missionId || undefined) as never,
      mode: run.mode,
      inputs: checkpoint.inputs,
      createdBy: 'core-api:rehydrate',
      correlationId: correlationId as never,
      seedCompletedOutputs: checkpoint.completedOutputs,
      branchedFromCheckpointId: checkpoint.id,
      initialSequence,
      budget: { maxCostUsd: policy.budget.perRunUsd, warnAtPercent: 80, maxTokens: 1_000_000 },
    });
    this.handles.set(run.id, handle);
    this.subscribeFinalize(run.id, run.organizationId, handle);
    return handle.snapshot().state;
  }

  /** Resolves checkpoint data from the durable store, falling back to legacy run checkpoints. */
  private async resolveCheckpointData(
    run: WorkflowRunRecord,
    checkpointId: string | undefined,
  ): Promise<{ id: string; inputs: Record<string, unknown>; completedOutputs: Record<string, unknown>; sequence: number } | undefined> {
    if (checkpointId) {
      const stored = await this.store.getAny<WorkflowCheckpoint>('workflow_checkpoints', checkpointId);
      if (stored && stored.runId === run.id) {
        return { id: stored.id, inputs: stored.inputs, completedOutputs: stored.completedOutputs, sequence: stored.sequence };
      }
      const legacy = run.checkpoints.find((c) => c.eventId === checkpointId);
      return legacy ? { id: legacy.eventId, inputs: legacy.inputsSnapshot, completedOutputs: {}, sequence: 0 } : undefined;
    }
    const storedList = await this.store.list<WorkflowCheckpoint>('workflow_checkpoints', {
      organizationId: run.organizationId,
      filters: { runId: run.id },
      limit: 500,
    });
    const latest = [...storedList].sort((a, b) => a.sequence - b.sequence).at(-1);
    if (latest) {
      return { id: latest.id, inputs: latest.inputs, completedOutputs: latest.completedOutputs, sequence: latest.sequence };
    }
    const legacy = run.checkpoints[run.checkpoints.length - 1];
    return legacy ? { id: legacy.eventId, inputs: legacy.inputsSnapshot, completedOutputs: {}, sequence: 0 } : undefined;
  }

  /** Patches the stored run/trace from the runner's terminal result (result values only). */
  private subscribeFinalize(runId: string, organizationId: string, handle: RunHandle): void {
    handle.result.then(
      async (result) => {
        this.handles.delete(runId);
        const run = await this.repository.findRun(runId, organizationId).catch(() => null);
        if (!run) return;
        const endedAt = new Date().toISOString();
        const cost = {
          ...run.cost,
          totalCostUsd: result.costUsd,
          totalTokens: result.tokens,
        };
        await this.repository.patchRun(runId, organizationId, {
          state: result.state,
          endedAt,
          durationMs: run.startedAt ? Date.now() - new Date(run.startedAt).getTime() : undefined,
          cost,
          ...(result.error
            ? { error: { code: result.error.code, message: result.error.message } }
            : {}),
        }).catch(() => undefined);
        const trace = await this.repository.findTraceByRun(runId, organizationId).catch(() => null);
        if (trace) {
          await this.repository.patchTrace(trace.id, organizationId, {
            status: result.state,
            endedAt,
            cost,
            eventCount: await this.events.latestSequence(organizationId, runId).catch(() => trace.eventCount),
            ...(result.error
              ? { error: { code: result.error.code, message: result.error.message } }
              : {}),
          }).catch(() => undefined);
        }
      },
      async () => {
        this.handles.delete(runId);
        await this.repository.patchRun(runId, organizationId, {
          state: 'failed',
          endedAt: new Date().toISOString(),
        }).catch(() => undefined);
      },
    );
  }

  /** Maps runner-thrown errors (`WEFT-XXX-NNN: message`) onto WeftException. */
  private mapRunnerError(error: unknown, runId?: string): WeftException {
    if (error instanceof WeftException) return error;
    const message = error instanceof Error ? error.message : String(error);
    const match = /^(WEFT-[A-Z]+-\d+):\s*(.*)$/.exec(message);
    if (match) {
      return new WeftException({ code: match[1] as never, message: match[2] ?? message });
    }
    if (runId && /unknown run/i.test(message)) {
      return WeftException.conflict(
        `Run ${runId} is not managed by this process (it may have started before a restart)`,
        'WEFT-RUN-001',
      );
    }
    return WeftException.internal(message);
  }

  private async workspaceIdOf(organizationId: string, workflowVersionId: string): Promise<string> {
    const version = await this.workflows.getVersion(organizationId, workflowVersionId);
    const definition = await this.workflows.getDefinition(organizationId, version.workflowId);
    return definition.workspaceId;
  }
}

export { TERMINAL_RUN_STATES };
