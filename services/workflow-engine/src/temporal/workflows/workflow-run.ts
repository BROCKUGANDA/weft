/**
 * Temporal workflow: `workflowRun`.
 *
 * NOTE: this file is typechecked with `npm run typecheck:temporal` because it
 * imports `@temporalio/workflow`, which is only present after a workspace
 * install. The workflow drives the exact same `GraphExecutor` as the in-memory
 * runner — durable orchestration state lives here, in Temporal, and the only
 * non-deterministic effects cross activity boundaries.
 *
 * Determinism rules honored here:
 *  - ids and fingerprints are hash-derived (no crypto randomness, no ULIDs)
 *  - timers go through `sleep`, approvals through signals + `condition`
 *  - every event is durably recorded through the `recordEvent` activity
 *  - policy is resolved once at start and replayed from history
 *  - `Date.now` is patched by the Temporal sandbox and replay-stable
 */

import {
  ApplicationFailure,
  condition,
  defineQuery,
  defineSignal,
  proxyActivities,
  setHandler,
  sleep,
} from '@temporalio/workflow';
import type { WorkflowVersion } from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';
import { GraphExecutor } from '../../graph/executor.js';
import { RunEventLog } from '../../events/event-log.js';
import { PolicyGuard } from '../../policy/policy-guard.js';
import { deterministicIdFactory } from '../../ids.js';
import type {
  ApprovalOutcome,
  ExecutorControl,
  PolicySnapshot,
  RunResult,
  RunStateSnapshot,
  StartRunRequest,
  WorkflowCheckpoint,
} from '../../types.js';

// ---------------------------------------------------------------------------
// Signals / queries
// ---------------------------------------------------------------------------

export interface ControlSignal {
  action: 'pause' | 'resume' | 'cancel';
  reason?: string;
}

export const controlSignal = defineSignal<ControlSignal[]>('weft.control');

export interface ApprovalSignal {
  nodeId: string;
  fingerprint: string;
  decision: 'approved' | 'rejected';
  approverId: string;
  approverRole: string;
  note?: string;
}

export const approvalSignal = defineSignal<ApprovalSignal[]>('weft.approvalDecision');

export const stateQuery = defineQuery<RunStateSnapshot>('weft.state');

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

const activities = proxyActivities<{
  invokeAgent: (request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  invokeTool: (request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  verifyOutput: (request: Record<string, unknown>) => Promise<{
    passed: boolean;
    findings: string[];
    costUsd?: number;
    tokens?: number;
  }>;
  saveApprovalRequested: (request: Record<string, unknown>) => Promise<void>;
  persistPayload: (request: Record<string, unknown>) => Promise<{ payloadRef: string }>;
  recordEvent: (envelope: EventEnvelope) => Promise<void>;
  policySnapshot: (organizationId: string) => Promise<PolicySnapshot>;
  saveCheckpoint: (checkpoint: WorkflowCheckpoint) => Promise<void>;
}>({
  startToCloseTimeout: '10 minutes',
  retry: { maximumAttempts: 3 },
});

// ---------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------

export interface WorkflowRunSpec {
  version: WorkflowVersion;
  request: StartRunRequest;
  runId: string;
  seedCompletedOutputs?: Record<string, unknown>;
}

interface NormalizedActivityOutput {
  output: unknown;
  costUsd: number;
  tokens: number;
  agentRunId?: string;
  toolRunId?: string;
  error?: { code: string; message: string; retryable: boolean; errorClass?: string };
}

function normalizeOutput(raw: Record<string, unknown> | unknown): NormalizedActivityOutput {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const value = raw as Record<string, unknown>;
    return {
      output: value['output'],
      costUsd: typeof value['costUsd'] === 'number' ? value['costUsd'] : 0,
      tokens:
        (typeof value['promptTokens'] === 'number' ? value['promptTokens'] : 0) +
        (typeof value['completionTokens'] === 'number' ? value['completionTokens'] : 0),
      agentRunId: typeof value['agentRunId'] === 'string' ? value['agentRunId'] : undefined,
      toolRunId: typeof value['toolRunId'] === 'string' ? value['toolRunId'] : undefined,
      error: value['error'] as NormalizedActivityOutput['error'],
    };
  }
  return { output: raw, costUsd: 0, tokens: 0 };
}

// ---------------------------------------------------------------------------
// The workflow
// ---------------------------------------------------------------------------

export async function workflowRun(spec: WorkflowRunSpec): Promise<RunResult> {
  let paused = false;
  let cancelled = false;
  const decisions = new Map<string, ApprovalOutcome>();

  setHandler(controlSignal, (signal: ControlSignal) => {
    if (signal.action === 'pause') paused = true;
    else if (signal.action === 'resume') paused = false;
    else cancelled = true;
  });

  setHandler(approvalSignal, (signal: ApprovalSignal) => {
    decisions.set(`${signal.nodeId}:${signal.fingerprint}`, {
      decision: signal.decision,
      approvals: [
        {
          approverId: signal.approverId,
          approverRole: signal.approverRole,
          decision: signal.decision,
          at: new Date().toISOString(),
          note: signal.note,
          operationFingerprint: signal.fingerprint,
        },
      ],
    });
  });

  // Fresh policy per consequential step: the host re-reads the current
  // snapshot (including emergency stop) through the activity every time.
  const policy = new PolicyGuard(async () =>
    activities.policySnapshot(spec.request.organizationId),
  );

  // The RunEventLog sequences and validates envelopes deterministically; its
  // sink is the durable recordEvent activity.
  const log = new RunEventLog(
    {
      organizationId: spec.request.organizationId,
      workspaceId: spec.request.workspaceId,
      workflowId: spec.version.definitionId,
      workflowVersionId: spec.version.id,
      runId: spec.runId,
      correlationId:
        spec.request.correlationId ?? deterministicIdFactory.checkpointId(`corr:${spec.runId}`),
    },
    {
      append: async (envelope) => {
        await activities.recordEvent(envelope);
      },
    },
    (sequence) => `evt_${deterministicIdFactory.checkpointId(`evt:${spec.runId}:${sequence}`)}`,
  );

  const port = {
    async invokeAgent(
      ctx: unknown,
      node: unknown,
      input: unknown,
      signal: AbortSignal,
    ): Promise<NormalizedActivityOutput> {
      const nodeRecord = node as { agentVersionId: string; agentId: string; id: string; timeoutMs?: number };
      void signal; // AbortSignal is not serializable into activities; the activity derives its own from Temporal context.
      return normalizeOutput(
        await activities.invokeAgent({
          agentVersionId: nodeRecord.agentVersionId,
          agentId: nodeRecord.agentId,
          nodeId: nodeRecord.id,
          runId: (ctx as { runId: string }).runId,
          input,
          timeoutMs: nodeRecord.timeoutMs,
        }),
      );
    },
    async invokeTool(
      ctx: unknown,
      node: unknown,
      input: unknown,
      signal: AbortSignal,
    ): Promise<NormalizedActivityOutput> {
      const nodeRecord = node as {
        id: string;
        toolDefinitionId: string;
        connectorId?: string;
        timeoutMs?: number;
      };
      const ctxRecord = ctx as {
        runId: string;
        organizationId: string;
        workspaceId: string;
        correlationId: string;
      };
      void signal;
      return normalizeOutput(
        await activities.invokeTool({
          toolId: nodeRecord.toolDefinitionId,
          connectorId: nodeRecord.connectorId,
          input,
          runId: ctxRecord.runId,
          nodeId: nodeRecord.id,
          organizationId: ctxRecord.organizationId,
          workspaceId: ctxRecord.workspaceId,
          correlationId: ctxRecord.correlationId,
          timeoutMs: nodeRecord.timeoutMs,
        }),
      );
    },
    async verifyOutput(
      ctx: unknown,
      node: unknown,
      payload: unknown,
      signal: AbortSignal,
    ): Promise<{ passed: boolean; findings: string[]; costUsd?: number; tokens?: number }> {
      const nodeRecord = node as {
        verifierAgentVersionId?: string;
        criteria: string[];
        id: string;
        timeoutMs?: number;
      };
      void signal;
      return activities.verifyOutput({
        verifierAgentVersionId: nodeRecord.verifierAgentVersionId,
        criteria: nodeRecord.criteria,
        payload,
        runId: (ctx as { runId: string }).runId,
        nodeId: nodeRecord.id,
        timeoutMs: nodeRecord.timeoutMs,
      });
    },
    async waitForApproval(
      ctx: unknown,
      request: {
        approvalId: string;
        nodeId: string;
        fingerprint: string;
        expiryMs: number;
        summary: string;
        allowedOperations: string[];
        requiredRole: string;
        requiredApprovals: number;
      },
      signal: AbortSignal,
    ): Promise<ApprovalOutcome> {
      void signal;
      // Persist the approval request so the core API can present it.
      await activities.saveApprovalRequested({ ...request, runId: (ctx as { runId: string }).runId });
      const key = `${request.nodeId}:${request.fingerprint}`;
      const alreadyDecided = decisions.get(key);
      if (alreadyDecided) return alreadyDecided;
      if (request.expiryMs > 0) {
        const resolvedInTime = await condition(() => decisions.has(key), request.expiryMs);
        if (!resolvedInTime) return { decision: 'expired', approvals: [] };
      } else {
        await condition(() => decisions.has(key));
      }
      return decisions.get(key) ?? { decision: 'expired', approvals: [] };
    },
    async waitDelay(_ctx: unknown, ms: number, _signal: AbortSignal): Promise<void> {
      await sleep(ms);
    },
    async persistPayload(
      ctx: unknown,
      node: unknown,
      value: unknown,
    ): Promise<{ payloadRef: string }> {
      const ctxRecord = ctx as { runId: string; organizationId: string };
      return activities.persistPayload({
        organizationId: ctxRecord.organizationId,
        runId: ctxRecord.runId,
        nodeId: (node as { id?: string })?.id ?? 'final-result',
        value,
      });
    },
    async recordEvent(ctx: unknown, envelope: EventEnvelope): Promise<void> {
      void ctx;
      await activities.recordEvent(envelope);
    },
  };

  const executor = new GraphExecutor({
    graph: spec.version,
    activities: port as never,
    policy,
    // Checkpoints persist durably through the saveCheckpoint activity after
    // every completed node (no in-memory store inside the workflow).
    checkpoints: {
      save: async (checkpoint: WorkflowCheckpoint) => {
        await activities.saveCheckpoint(checkpoint);
      },
      list: async () => [],
      get: async () => undefined,
    },
    log,
    ids: deterministicIdFactory,
    seedCompletedOutputs: spec.seedCompletedOutputs,
  });

  setHandler(stateQuery, () => executor.getSnapshot());

  const ctx = {
    runId: spec.runId,
    organizationId: spec.request.organizationId,
    workspaceId: spec.request.workspaceId,
    missionId: spec.request.missionId,
    workflowVersionId: spec.version.id,
    workflowDefinitionId: spec.version.definitionId,
    correlationId:
      spec.request.correlationId ?? deterministicIdFactory.checkpointId(`corr:${spec.runId}`),
    mode: spec.request.mode,
    createdBy: spec.request.createdBy,
    inputs: spec.request.inputs,
    budget: {
      maxCostUsd: spec.request.budget?.maxCostUsd ?? 25,
      warnAtPercent: spec.request.budget?.warnAtPercent ?? 80,
      maxTokens: spec.request.budget?.maxTokens ?? 1_000_000,
    },
  };

  const control: ExecutorControl = {
    isCancelled: () => cancelled,
    waitWhilePaused: async () => {
      while (paused && !cancelled) {
        await condition(() => !paused || cancelled);
      }
    },
    signal: () => new AbortController().signal,
  };

  try {
    return await executor.run(ctx as never, control);
  } catch (error) {
    throw ApplicationFailure.nonRetryable(
      error instanceof Error ? error.message : String(error),
      'WorkflowRunFailed',
    );
  }
}
