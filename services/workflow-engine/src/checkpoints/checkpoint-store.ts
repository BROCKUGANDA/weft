/**
 * Named checkpoints for safe retry and branching.
 *
 * A checkpoint captures the full deterministic position of a run: the outputs
 * of every completed node, the inputs, the event sequence and the cost
 * ledger. Branching always produces a NEW run id — checkpoints are never
 * replayed into the original run.
 */

import type { RunState, WorkflowRunId } from '@weft/shared-types';
import type { CheckpointStore, WorkflowCheckpoint } from '../types.ts';

export class InMemoryCheckpointStore implements CheckpointStore {
  private readonly checkpoints = new Map<string, WorkflowCheckpoint>();

  async save(checkpoint: WorkflowCheckpoint): Promise<void> {
    this.checkpoints.set(checkpoint.id, checkpoint);
  }

  async list(runId: WorkflowRunId): Promise<WorkflowCheckpoint[]> {
    return [...this.checkpoints.values()]
      .filter((checkpoint) => checkpoint.runId === runId)
      .sort((a, b) => a.sequence - b.sequence);
  }

  async get(checkpointId: string): Promise<WorkflowCheckpoint | undefined> {
    return this.checkpoints.get(checkpointId);
  }
}

/**
 * Activity-backed store for the Temporal deployment: the workflow calls the
 * save activity (durable), while the operator (core-api) reads checkpoints
 * through whatever durable implementation is wired in.
 */
export function createPersistingCheckpointStore(
  inner: CheckpointStore,
  persist: (checkpoint: WorkflowCheckpoint) => Promise<void>,
): CheckpointStore {
  return {
    async save(checkpoint) {
      await persist(checkpoint);
      await inner.save(checkpoint);
    },
    list: (runId) => inner.list(runId),
    get: (checkpointId) => inner.get(checkpointId),
  };
}

export interface CheckpointBranchPlan {
  sourceRunId: WorkflowRunId;
  checkpointId: string;
  state: RunState;
  completedOutputs: Record<string, unknown>;
  inputs: Record<string, unknown>;
}

/** Validates a checkpoint is branchable and returns the plan for the new run. */
export function planBranchFromCheckpoint(
  checkpoint: WorkflowCheckpoint | undefined,
): CheckpointBranchPlan {
  if (!checkpoint) {
    throw new Error('WEFT-GRAPH-002: checkpoint not found; cannot branch');
  }
  const completedNodeCount = Object.keys(checkpoint.completedOutputs).length;
  if (completedNodeCount === 0) {
    throw new Error('WEFT-GRAPH-003: checkpoint has no completed nodes; branch from a later checkpoint');
  }
  return {
    sourceRunId: checkpoint.runId,
    checkpointId: checkpoint.id,
    state: checkpoint.state,
    completedOutputs: structuredClone(checkpoint.completedOutputs),
    inputs: structuredClone(checkpoint.inputs),
  };
}
