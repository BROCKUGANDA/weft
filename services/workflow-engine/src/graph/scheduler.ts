/**
 * Deterministic graph scheduling.
 *
 * Pure functions over the `@weft/shared-types` workflow graph: topological
 * validation, frontier computation (which nodes are ready), condition-edge
 * pruning and skip cascade. No I/O, no timers, no randomness — the same code
 * runs inside the Temporal workflow and the in-memory runner.
 */

import { computeTopology } from '@weft/shared-types';
import type {
  ConditionNode,
  JoinNode,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeId,
} from '@weft/shared-types';

export class WorkflowGraphError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'WorkflowGraphError';
    this.code = code;
  }
}

export type NodeStatus = 'completed' | 'skipped';

export interface NodeOutcome {
  status: NodeStatus;
  output?: unknown;
  /** Condition nodes record which branch went live. */
  branch?: boolean;
  /** True when an exception handler substituted or absorbed the failure. */
  handledFailure?: boolean;
}

export interface FrontierState {
  completed: Map<WorkflowNodeId, NodeOutcome>;
  deadEdges: Set<string>;
}

export interface Schedule {
  order: string[];
  byId: Map<string, WorkflowNode>;
  incoming: Map<string, WorkflowEdge[]>;
  outgoing: Map<string, WorkflowEdge[]>;
  cyclicNodeIds: string[];
}

export function buildSchedule(graph: WorkflowGraph): Schedule {
  const topology = computeTopology(graph);
  if (!topology.topologicalOrder) {
    throw new WorkflowGraphError(
      'WEFT-GRAPH-001',
      `Workflow graph contains a cycle involving nodes: ${topology.cyclicNodeIds.join(', ')}`,
    );
  }
  const byId = new Map<string, WorkflowNode>();
  const incoming = new Map<string, WorkflowEdge[]>();
  const outgoing = new Map<string, WorkflowEdge[]>();
  for (const node of graph.nodes) {
    byId.set(node.id, node);
    incoming.set(node.id, []);
    outgoing.set(node.id, []);
  }
  for (const edge of graph.edges) {
    if (!byId.has(edge.sourceId) || !byId.has(edge.targetId)) continue;
    incoming.get(edge.targetId)!.push(edge);
    outgoing.get(edge.sourceId)!.push(edge);
  }
  return { order: topology.topologicalOrder, byId, incoming, outgoing, cyclicNodeIds: [] };
}

export function newFrontierState(seedOutputs?: Record<string, unknown>): FrontierState {
  const completed = new Map<WorkflowNodeId, NodeOutcome>();
  if (seedOutputs) {
    for (const [nodeId, output] of Object.entries(seedOutputs)) {
      completed.set(nodeId as WorkflowNodeId, { status: 'completed', output });
    }
  }
  return { completed, deadEdges: new Set<string>() };
}

/** An edge can still deliver a payload: not pruned and its source can complete. */
function edgeCanArrive(state: FrontierState, edge: WorkflowEdge): boolean {
  if (state.deadEdges.has(edge.id)) return false;
  const source = state.completed.get(edge.sourceId);
  if (source?.status === 'skipped') return false;
  return true;
}

/** An edge has delivered: its source completed successfully on a live edge. */
function edgeHasArrived(state: FrontierState, edge: WorkflowEdge): boolean {
  if (state.deadEdges.has(edge.id)) return false;
  const source = state.completed.get(edge.sourceId);
  return source?.status === 'completed';
}

/**
 * Marks every node whose incoming paths were all pruned as skipped, cascading
 * until a fixpoint. Returns the newly skipped node ids so the executor can
 * emit `node.skipped` events.
 */
export function markSkippedNodes(schedule: Schedule, state: FrontierState): WorkflowNodeId[] {
  const skipped: WorkflowNodeId[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of schedule.order) {
      const node = schedule.byId.get(id)!;
      if (state.completed.has(node.id)) continue;
      const edges = schedule.incoming.get(node.id) ?? [];
      // Root nodes (no incoming edges) are entry points, never pruned.
      if (edges.length === 0) continue;
      const canArrive = edges.filter((edge) => edgeCanArrive(state, edge));
      if (canArrive.length === 0) {
        state.completed.set(node.id, { status: 'skipped' });
        skipped.push(node.id);
        changed = true;
      }
    }
  }
  return skipped;
}

export interface FrontierReport {
  ready: WorkflowNodeId[];
  done: boolean;
}

/**
 * Computes the next executable batch. A node is ready when every edge that can
 * still arrive has arrived (source completed on a live edge). Join nodes apply
 * their own strategy over live incoming edges:
 *  - `all`: every edge that can arrive must have arrived
 *  - `any`: at least one arrived
 *  - `count`: at least `count` arrived
 */
export function computeReadyNodes(schedule: Schedule, state: FrontierState): FrontierReport {
  const ready: WorkflowNodeId[] = [];
  let pendingRemain = false;

  for (const id of schedule.order) {
    const node = schedule.byId.get(id)!;
    if (state.completed.has(node.id)) continue;
    const edges = schedule.incoming.get(node.id) ?? [];
    const canArrive = edges.filter((edge) => edgeCanArrive(state, edge));
    const arrived = canArrive.filter((edge) => edgeHasArrived(state, edge));

    if (node.kind === 'join') {
      const join = node as JoinNode;
      const required =
        join.strategy === 'any'
          ? 1
          : join.strategy === 'count'
            ? (join.count ?? canArrive.length)
            : canArrive.length;
      if (arrived.length >= required) {
        ready.push(node.id);
      } else {
        pendingRemain = true;
      }
      continue;
    }

    if (arrived.length === canArrive.length) {
      ready.push(node.id);
    } else {
      pendingRemain = true;
    }
  }

  return { ready, done: !pendingRemain && ready.length === 0 };
}

/** Number of incoming edges of a node that have delivered their payload. */
export function countArrivedEdges(
  schedule: Schedule,
  state: FrontierState,
  nodeId: WorkflowNodeId,
): number {
  return (schedule.incoming.get(nodeId as string) ?? []).filter((edge) =>
    edgeHasArrived(state, edge),
  ).length;
}

/**
 * After a condition node completes, its outgoing edges are pruned to the
 * selected branch. Returns the ids of edges that became dead.
 */
export function pruneConditionEdges(
  schedule: Schedule,
  state: FrontierState,
  condition: ConditionNode,
  branch: boolean,
): string[] {
  const selectedPort = branch ? condition.trueLabel : condition.falseLabel;
  const newlyDead: string[] = [];
  for (const edge of schedule.outgoing.get(condition.id) ?? []) {
    if (edge.sourcePort !== selectedPort && !state.deadEdges.has(edge.id)) {
      state.deadEdges.add(edge.id);
      newlyDead.push(edge.id);
    }
  }
  return newlyDead;
}
