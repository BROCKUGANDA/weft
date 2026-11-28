import { Injectable } from '@nestjs/common';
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
import { ApprovalsService } from '../approvals/approvals.service';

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
  constructor(
    private readonly repository: RunsRepository,
    private readonly events: RunEventStore,
    private readonly authorization: AuthorizationService,
    private readonly workflows: WorkflowsService,
    private readonly approvals: ApprovalsService,
    private readonly audit: AuditService,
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
      missionId: input.missionId ?? '',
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

    await this.events.append({
      organizationId: tenant.organizationId,
      workspaceId: run.workspaceId,
      runId,
      workflowVersionId: version.id,
      correlationId,
      type: 'run.created',
      meta: { mode: input.mode, createdBy: tenant.userId },
    });

    // Human-governed modes wait for an approval bound to the exact operation
    // fingerprint before any execution happens.
    if (input.mode !== 'simulation') {
      const fingerprint = createHash('sha256')
        .update(JSON.stringify({ workflowVersionId: version.id, mode: input.mode, inputs: input.inputs }))
        .digest('hex');
      const approval = await this.approvals.create(
        {
          organizationId: tenant.organizationId,
          runId,
          nodeId: 'run:start',
          operation: {
            toolId: `workflow:${version.id}`,
            summary: `Start run of workflow version ${version.id} in ${input.mode} mode`,
            arguments: input.inputs,
            fingerprint,
          },
          requestedBy: tenant.userId,
          policyVersion: decision.policyVersion,
        },
        correlationId,
      );
      await this.repository.patchRun(runId, tenant.organizationId, {
        state: 'waiting_for_approval',
        approvalIds: [approval.id],
      });
      await this.events.append({
        organizationId: tenant.organizationId,
        workspaceId: run.workspaceId,
        runId,
        workflowVersionId: version.id,
        correlationId,
        type: 'approval.requested',
        meta: { approvalId: approval.id, fingerprint },
      });
      await this.audit.append(tenant.organizationId, {
        actorId: tenant.userId,
        actorType: 'user',
        action: 'run.awaiting_approval',
        targetType: 'run',
        targetId: runId,
        outcome: 'success',
        metadata: { approvalId: approval.id, fingerprint },
      }, correlationId);
      return (await this.repository.findRun(runId, tenant.organizationId))!;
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
    return run;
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

    let nextState: RunState;
    let eventType: Parameters<RunEventStore['append']>[0]['type'];
    let patch: Partial<WorkflowRunRecord> = {};

    switch (input.action) {
      case 'pause':
        if (!ACTIVE_RUN_STATES.includes(run.state) || run.state === 'paused') {
          throw WeftException.conflict(`Run ${runId} cannot be paused from state ${run.state}`, 'WEFT-RUN-001');
        }
        nextState = 'paused';
        eventType = 'run.paused';
        break;
      case 'resume':
        if (run.state !== 'paused' && run.state !== 'waiting_for_approval' && run.state !== 'waiting_for_input') {
          throw WeftException.conflict(`Run ${runId} cannot be resumed from state ${run.state}`, 'WEFT-RUN-001');
        }
        nextState = 'running';
        eventType = 'run.resumed';
        break;
      case 'cancel':
        nextState = 'cancelled';
        eventType = 'run.cancelled';
        patch = { endedAt: now, durationMs: run.startedAt ? Date.now() - new Date(run.startedAt).getTime() : undefined };
        break;
      case 'retry_from_checkpoint': {
        if (run.state !== 'failed' && run.state !== 'paused') {
          throw WeftException.conflict(
            `Run ${runId} can only be retried from a checkpoint in failed or paused state (is ${run.state})`,
            'WEFT-RUN-001',
          );
        }
        const checkpoint = input.checkpointId
          ? run.checkpoints.find((c) => c.eventId === input.checkpointId)
          : run.checkpoints[run.checkpoints.length - 1];
        if (!checkpoint) {
          throw WeftException.notFound(`Checkpoint ${input.checkpointId ?? 'latest'} not found on run ${runId}`, 'WEFT-RUN-002');
        }
        nextState = 'retrying';
        eventType = 'run.resumed';
        patch = { checkpoints: [...run.checkpoints] };
        break;
      }
      default:
        throw WeftException.invalid(`Unknown control action`, 'WEFT-DATA-001');
    }

    // Record a checkpoint when pausing so replay/branch has an anchor.
    if (input.action === 'pause') {
      const envelope = await this.events.append({
        organizationId: tenant.organizationId,
        workspaceId: run.workspaceId,
        runId,
        workflowVersionId: run.workflowVersionId,
        correlationId,
        type: 'run.paused',
        meta: { reason: input.reason, checkpoint: true },
      });
      const checkpoint: CheckpointRecord = {
        eventId: envelope.eventId,
        sequence: envelope.sequence,
        state: 'paused',
        createdAt: now,
        ...(input.reason ? { reason: input.reason } : {}),
        inputsSnapshot: run.inputs,
      };
      patch = { ...patch, checkpoints: [...run.checkpoints, checkpoint] };
    }

    patch = { ...patch, state: nextState };
    const updated = await this.repository.patchRun(runId, tenant.organizationId, patch);
    if (!updated) {
      throw WeftException.notFound(`Run ${runId} not found`, 'WEFT-RUN-002');
    }

    if (input.action !== 'pause') {
      await this.events.append({
        organizationId: tenant.organizationId,
        workspaceId: run.workspaceId,
        runId,
        workflowVersionId: run.workflowVersionId,
        correlationId,
        type: eventType,
        meta: { action: input.action, ...(input.reason ? { reason: input.reason } : {}), ...(input.checkpointId ? { checkpointId: input.checkpointId } : {}) },
      });
    }

    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: `run.${input.action}`,
      targetType: 'run',
      targetId: runId,
      outcome: 'success',
      metadata: { from: run.state, to: nextState },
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

  /** Branching creates a NEW run from a checkpoint; the original is never mutated. */
  async branchFromCheckpoint(
    tenant: { organizationId: string; userId: string },
    runId: string,
    checkpointId: string | undefined,
    correlationId: string,
  ): Promise<WorkflowRunRecord> {
    const original = await this.get(tenant.organizationId, runId);
    const checkpoint = checkpointId
      ? original.checkpoints.find((c) => c.eventId === checkpointId)
      : original.checkpoints[original.checkpoints.length - 1];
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
      inputs: checkpoint.inputsSnapshot,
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
    await this.events.append({
      organizationId: tenant.organizationId,
      workspaceId: branch.workspaceId,
      runId: branchRunId,
      workflowVersionId: branch.workflowVersionId,
      correlationId,
      type: 'run.created',
      meta: { branchFromRunId: runId, branchFromCheckpointId: checkpoint.eventId, createdBy: tenant.userId },
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'run.branched_from_checkpoint',
      targetType: 'run',
      targetId: branchRunId,
      outcome: 'success',
      metadata: { branchFromRunId: runId, checkpointId: checkpoint.eventId },
    }, correlationId);
    return branch;
  }

  private async workspaceIdOf(organizationId: string, workflowVersionId: string): Promise<string> {
    const version = await this.workflows.getVersion(organizationId, workflowVersionId);
    const definition = await this.workflows.getDefinition(organizationId, version.workflowId);
    return definition.workspaceId;
  }
}

export { TERMINAL_RUN_STATES };
