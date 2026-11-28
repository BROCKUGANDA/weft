/**
 * Client-side connection validation for the workflow graph.
 *
 * The API re-validates everything server-side (ValidationReport); this mirror
 * exists so the editor can refuse an incompatible gesture IMMEDIATELY and with
 * a reason string — the acceptance criterion is that refusal is never silent.
 *
 * Pure functions only (unit tested).
 */

import type { WorkflowGraph, WorkflowNode, WorkflowNodeKind, EdgeType } from '@weft/shared-types';

export interface ConnectionProposal {
  sourceId: string;
  targetId: string;
  sourceKind: WorkflowNodeKind;
  targetKind: WorkflowNodeKind;
  /** Edge type the editor intends to draw. */
  type?: EdgeType;
}

export interface ConnectionRejection {
  ok: false;
  /** Always shown to the user via toast + validation panel. */
  reason: string;
  code: string;
}

export interface ConnectionAcceptance {
  ok: true;
  type: EdgeType;
}

export type ConnectionResult = ConnectionRejection | ConnectionAcceptance;

/** Which target kinds each source kind may feed with a data/control edge. */
const SOURCE_COMPATIBILITY: Partial<Record<WorkflowNodeKind, WorkflowNodeKind[]>> = {
  trigger: ['input', 'agent', 'tool', 'transform', 'condition', 'parallel_branch', 'output', 'context_source', 'memory', 'end'],
  input: ['agent', 'tool', 'transform', 'condition', 'parallel_branch', 'join', 'output', 'context_source', 'memory', 'end'],
  context_source: ['agent', 'tool', 'transform', 'join'],
  memory: ['agent', 'tool'],
  agent: ['agent', 'tool', 'transform', 'condition', 'parallel_branch', 'join', 'verification_gate', 'approval_gate', 'output', 'memory', 'end'],
  tool: ['agent', 'tool', 'transform', 'condition', 'parallel_branch', 'join', 'verification_gate', 'approval_gate', 'output', 'memory', 'end'],
  transform: ['agent', 'tool', 'transform', 'condition', 'parallel_branch', 'join', 'output', 'end'],
  condition: ['agent', 'tool', 'transform', 'parallel_branch', 'join', 'output', 'end'],
  parallel_branch: ['agent', 'tool', 'transform', 'join', 'output', 'end'],
  join: ['agent', 'tool', 'transform', 'output', 'verification_gate', 'approval_gate', 'end'],
  verification_gate: ['agent', 'tool', 'transform', 'join', 'output', 'end'],
  approval_gate: ['agent', 'tool', 'transform', 'join', 'output', 'end'],
  delay: ['agent', 'tool', 'transform', 'join', 'output', 'end'],
  retry: ['agent', 'tool', 'transform', 'join', 'output', 'end'],
  exception_handler: ['agent', 'tool', 'transform', 'join', 'output', 'end'],
  output: ['end'],
  end: [],
};

const SOURCE_KIND_LABEL: Partial<Record<WorkflowNodeKind, string>> = {
  trigger: 'trigger nodes',
  input: 'input nodes',
  context_source: 'context sources',
  memory: 'memory nodes',
  output: 'output nodes',
  end: 'end nodes',
};

const TARGET_KIND_LABEL: Partial<Record<WorkflowNodeKind, string>> = {
  trigger: 'trigger nodes',
  output: 'output nodes',
  end: 'end nodes',
};

function label(kind: WorkflowNodeKind): string {
  return kind.replace(/_/g, ' ');
}

/**
 * Validates a proposed connection and returns either an acceptance (with the
 * edge type to draw) or a rejection carrying a human-readable reason string.
 */
export function validateConnection(
  proposal: ConnectionProposal,
  graph: Pick<WorkflowGraph, 'edges'>,
  findNode: (id: string) => WorkflowNode | undefined,
): ConnectionResult {
  const { sourceId, targetId, sourceKind, targetKind } = proposal;

  if (sourceId === targetId) {
    return {
      ok: false,
      code: 'SELF_LOOP',
      reason: 'A node cannot connect to itself — routes a value straight back to its own input.',
    };
  }

  if (targetKind === 'trigger') {
    return {
      ok: false,
      code: 'TRIGGER_INPUT',
      reason: 'Trigger nodes start workflows; they have no input port, so nothing may connect into them.',
    };
  }

  if (sourceKind === 'end') {
    return {
      ok: false,
      code: 'END_OUTPUT',
      reason: 'End nodes produce no output — connect from an upstream node instead.',
    };
  }

  if (sourceKind === 'output' && targetKind !== 'end') {
    return {
      ok: false,
      code: 'OUTPUT_EDGE',
      reason: 'Output nodes may only feed an end node — they are the terminal value of the workflow.',
    };
  }

  const allowed = SOURCE_COMPATIBILITY[sourceKind];
  // Error edges deliberately bypass the data-flow compatibility table: they
  // carry a failure, not a payload, and must reach the exception handler.
  if (proposal.type !== 'error' && targetKind !== 'exception_handler' && allowed && !allowed.includes(targetKind)) {
    return {
      ok: false,
      code: 'INCOMPATIBLE_KINDS',
      reason: `${SOURCE_KIND_LABEL[sourceKind] ?? `${label(sourceKind)} nodes`} cannot feed ${TARGET_KIND_LABEL[targetKind] ?? `${label(targetKind)} nodes`}: this edge would express a dependency the runtime cannot honor.`,
    };
  }

  const duplicate = graph.edges.some(
    (edge) => edge.sourceId === sourceId && edge.targetId === targetId,
  );
  if (duplicate) {
    return {
      ok: false,
      code: 'DUPLICATE_EDGE',
      reason: 'These nodes are already connected — duplicate edges would double-deliver the payload.',
    };
  }

  if (createsCycle(sourceId, targetId, graph.edges)) {
    return {
      ok: false,
      code: 'CIRCULAR_DEPENDENCY',
      reason: 'This connection would create a circular dependency between the nodes; execution would never terminate.',
    };
  }

  const source = findNode(sourceId);
  const target = findNode(targetId);

  if (proposal.type === 'approval' || sourceKind === 'approval_gate') {
    if (sourceKind !== 'approval_gate') {
      return {
        ok: false,
        code: 'INVALID_APPROVAL_EDGE',
        reason: 'Approval edges may only leave approval gates — they carry a human decision, not data.',
      };
    }
    if (targetKind === 'verification_gate') {
      return {
        ok: false,
        code: 'INVALID_APPROVAL_EDGE',
        reason: 'An approval decision cannot re-enter a verification gate; route it to an agent or output node.',
      };
    }
    return { ok: true, type: 'approval' };
  }

  if (proposal.type === 'error') {
    if (targetKind !== 'exception_handler') {
      const targetName = target ? `"${target.name}"` : 'that node';
      return {
        ok: false,
        code: 'MISSING_ERROR_HANDLER',
        reason: `Error edges must route to an exception handler — ${targetName} is a ${label(targetKind)} node.`,
      };
    }
    return { ok: true, type: 'error' };
  }

  if (proposal.type === 'memory') {
    if (sourceKind !== 'memory' && targetKind !== 'memory') {
      return {
        ok: false,
        code: 'INVALID_MEMORY_EDGE',
        reason: 'Memory edges connect memory nodes with agents or tools; neither endpoint is a memory node.',
      };
    }
    return { ok: true, type: 'memory' };
  }

  return { ok: true, type: proposal.type ?? 'data' };
}

function createsCycle(sourceId: string, targetId: string, edges: WorkflowGraph['edges']): boolean {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.sourceId) ?? [];
    list.push(edge.targetId);
    adjacency.set(edge.sourceId, list);
  }
  // Does target reach source already? Then source->target closes a cycle.
  const stack = [targetId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined || seen.has(current)) continue;
    if (current === sourceId) return true;
    seen.add(current);
    stack.push(...(adjacency.get(current) ?? []));
  }
  return false;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export interface GraphIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  nodeId?: string;
  edgeId?: string;
}

/** Lightweight structural checks for the ValidationPanel (server re-checks). */
export function inspectGraph(graph: WorkflowGraph): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const hasTrigger = graph.nodes.some((n) => n.kind === 'trigger');
  if (graph.nodes.length > 0 && !hasTrigger) {
    issues.push({
      code: 'MISSING_INPUT',
      severity: 'error',
      message: 'The graph has no trigger node — nothing can start this workflow.',
    });
  }
  const hasTerminal = graph.nodes.some((n) => n.kind === 'end' || n.kind === 'output');
  if (graph.nodes.length > 0 && !hasTerminal) {
    issues.push({
      code: 'MISSING_OUTPUT',
      severity: 'error',
      message: 'No output or end node — the workflow computes a value nobody receives.',
    });
  }
  for (const node of graph.nodes) {
    const connected = graph.edges.some((e) => e.sourceId === node.id || e.targetId === node.id);
    if (!connected) {
      issues.push({
        code: 'UNCONNECTED_NODE',
        severity: 'warning',
        message: `"${node.name}" is not connected to the graph.`,
        nodeId: node.id,
      });
    }
  }
  const handled = new Set(graph.edges.filter((e) => e.type === 'error').map((e) => e.sourceId));
  for (const edge of graph.edges) {
    if (edge.type === 'error' && !handled.has(edge.sourceId)) continue;
  }
  return issues;
}
