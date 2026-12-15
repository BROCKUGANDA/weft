/**
 * TemporalWorkflowRunner — the durable orchestration runner.
 *
 * `@temporalio/client` (and the worker) are loaded through a runtime-computed
 * specifier: the service must run and typecheck even before the workspace
 * install brings Temporal in, and bundlers must not try to resolve the
 * workflow client at build time.
 *
 * Composition with core-api: core-api validates `POST /runs`, then calls
 * `start()`; `POST /runs/{id}/control` maps to `control()`; the approval
 * decision endpoint forwards to the workflow through
 * `signalApproval()`; `GET /runs/{id}` uses `getState()`.
 */

import { newWorkflowRunId } from '../ids.js';
import type {
  ControlAction,
  RunHandle,
  RunResult,
  RunStateSnapshot,
  StartRunRequest,
  WorkflowRunner,
} from '../types.js';

// Structural views over the Temporal client, so this file typechecks without
// the dependency present and stays honest once it is installed.
interface TemporalWorkflowHandle {
  result(): Promise<unknown>;
  signal(signalName: string, payload: unknown): Promise<void>;
  query<T>(queryName: string): Promise<T>;
  cancel(): Promise<void>;
}

interface TemporalWorkflowClient {
  start(
    workflowName: string,
    options: { taskQueue: string; workflowId: string; args: unknown[] },
  ): Promise<TemporalWorkflowHandle>;
  getHandle(workflowId: string): TemporalWorkflowHandle;
}

export const WORKFLOW_NAME = 'workflowRun';
export const CONTROL_SIGNAL = 'weft.control';
export const APPROVAL_SIGNAL = 'weft.approvalDecision';
export const STATE_QUERY = 'weft.state';

export interface TemporalRunnerOptions {
  taskQueue: string;
  namespace?: string;
  address?: string;
  /** Resolves a published workflow version (shared with the in-memory runner). */
  loadWorkflowVersion(workflowVersionId: string): Promise<{
    id: string;
    definitionId: string;
    workspaceId: string;
    status: string;
    graph: unknown;
    contentHash: string;
  }>;
  /** Durable checkpoint store used client-side for `retry_from_checkpoint`. */
  checkpoints: {
    get(checkpointId: string): Promise<{
      id: string;
      runId: string;
      workflowVersionId: string;
      completedOutputs: Record<string, unknown>;
      inputs: Record<string, unknown>;
    } | undefined>;
  };
}

export class TemporalWorkflowRunner implements WorkflowRunner {
  private client: TemporalWorkflowClient | undefined;
  private clientPromise: Promise<TemporalWorkflowClient> | undefined;
  private readonly snapshots = new Map<string, RunStateSnapshot>();
  private readonly options: TemporalRunnerOptions;

  constructor(options: TemporalRunnerOptions) {
    this.options = options;
  }

  private async getClient(): Promise<TemporalWorkflowClient> {
    if (this.client) return this.client;
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        const moduleName = '@temporalio/client';
        const module = (await import(moduleName)) as {
          WorkflowClient: new (options?: {
            namespace?: string;
            address?: string;
          }) => TemporalWorkflowClient;
        };
        const instance = new module.WorkflowClient({
          namespace: this.options.namespace,
          address: this.options.address,
        });
        this.client = instance;
        return instance;
      })();
    }
    return this.clientPromise;
  }

  async start(request: StartRunRequest): Promise<RunHandle> {
    const version = await this.options.loadWorkflowVersion(request.workflowVersionId);
    if (version.status !== 'published') {
      throw new Error(`WEFT-GRAPH-003: workflow version ${version.id} is not published`);
    }
    const runId = request.runId ?? newWorkflowRunId();
    const client = await this.getClient();
    const handle = await client.start(WORKFLOW_NAME, {
      taskQueue: this.options.taskQueue,
      workflowId: runId,
      args: [
        {
          version,
          request,
          runId,
          seedCompletedOutputs: request.seedCompletedOutputs,
        },
      ],
    });
    const result = handle.result() as Promise<RunResult>;
    void result.then((final) => {
      this.snapshots.set(runId, {
        runId: final.runId,
        state: final.state,
        sequence: this.snapshots.get(runId)?.sequence ?? 0,
        currentNodeIds: [],
        costUsd: final.costUsd,
        tokens: final.tokens,
        result: final,
      });
    }).catch(() => undefined);
    return {
      runId,
      result,
      // Synchronous snapshot from the local cache (queries are async; the
      // cache is refreshed by getState() and by terminal results).
      snapshot: () =>
        this.snapshots.get(runId) ?? {
          runId,
          state: 'queued' as RunStateSnapshot['state'],
          sequence: 0,
          currentNodeIds: [],
          costUsd: 0,
          tokens: 0,
        },
    };
  }

  async control(
    runId: string,
    action: ControlAction,
    options?: { checkpointId?: string; reason?: string; organizationId?: string },
  ): Promise<RunStateSnapshot> {
    const client = await this.getClient();
    const handle = client.getHandle(runId);
    if (action === 'pause' || action === 'resume') {
      await handle.signal(CONTROL_SIGNAL, { action, reason: options?.reason });
    } else if (action === 'cancel') {
      await handle.signal(CONTROL_SIGNAL, { action: 'cancel', reason: options?.reason });
    } else {
      if (!options?.checkpointId) {
        throw new Error('WEFT-GRAPH-002: retry_from_checkpoint requires a checkpointId');
      }
      const checkpoint = await this.options.checkpoints.get(options.checkpointId);
      if (!checkpoint || checkpoint.runId !== runId) {
        throw new Error(`WEFT-GRAPH-002: checkpoint ${options.checkpointId} not found for run ${runId}`);
      }
      if (!options?.organizationId) {
        throw new Error(
          'WEFT-GRAPH-002: retry_from_checkpoint requires organizationId from the run record',
        );
      }
      // Branching always creates a NEW run id; the source run is cancelled.
      await handle.signal(CONTROL_SIGNAL, { action: 'cancel', reason: 'branched_from_checkpoint' });
      const version = await this.options.loadWorkflowVersion(checkpoint.workflowVersionId);
      const branchRunId = newWorkflowRunId();
      await client.start(WORKFLOW_NAME, {
        taskQueue: this.options.taskQueue,
        workflowId: branchRunId,
        args: [
          {
            version,
            request: {
              workflowVersionId: version.id,
              organizationId: options.organizationId,
              workspaceId: version.workspaceId,
              mode: 'prepared',
              inputs: checkpoint.inputs,
              createdBy: 'workflow-engine:branch',
              seedCompletedOutputs: checkpoint.completedOutputs,
              branchedFromRunId: runId,
              branchedFromCheckpointId: checkpoint.id,
            },
            runId: branchRunId,
            seedCompletedOutputs: checkpoint.completedOutputs,
          },
        ],
      });
    }
    return await this.getState(runId) as RunStateSnapshot;
  }

  /** Forwards a human approval decision into the waiting workflow. */
  async signalApproval(decision: {
    runId: string;
    nodeId: string;
    fingerprint: string;
    approved: boolean;
    approverId: string;
    approverRole: string;
    note?: string;
  }): Promise<void> {
    const client = await this.getClient();
    const handle = client.getHandle(decision.runId);
    await handle.signal(APPROVAL_SIGNAL, {
      nodeId: decision.nodeId,
      fingerprint: decision.fingerprint,
      decision: decision.approved ? 'approved' : 'rejected',
      approverId: decision.approverId,
      approverRole: decision.approverRole,
      note: decision.note,
    });
  }

  async getState(
    runId: string,
  ): Promise<RunStateSnapshot | undefined> {
    const client = await this.getClient().catch(() => undefined);
    if (!client) return undefined;
    const handle = client.getHandle(runId);
    const snapshot = await handle.query<RunStateSnapshot>(STATE_QUERY).catch(() => undefined);
    if (snapshot) this.snapshots.set(runId, snapshot);
    return snapshot;
  }
}
