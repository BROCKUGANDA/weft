import { describe, expect, it } from 'vitest';
import { validateConnection, inspectGraph, type ConnectionProposal } from '@/components/graph/ConnectionValidator';
import type { WorkflowGraph, WorkflowNode, WorkflowEdge } from '@weft/shared-types';

function node(id: string, kind: WorkflowNode['kind'], name = id): WorkflowNode {
  return {
    id,
    kind,
    name,
    position: { x: 0, y: 0, z: 0 },
    config: {},
  } as WorkflowNode;
}

function graphWith(...nodes: WorkflowNode[]): WorkflowGraph {
  return { nodes, edges: [] };
}

function edge(id: string, sourceId: string, targetId: string, type: WorkflowEdge['type']): WorkflowEdge {
  return {
    id,
    sourceId,
    targetId,
    type,
    sourcePort: 'out',
    targetPort: 'in',
    validation: 'valid',
    version: 1,
  } as WorkflowEdge;
}

const findIn = (graph: WorkflowGraph) => (id: string) => graph.nodes.find((n) => n.id === id);

function propose(
  source: WorkflowNode,
  target: WorkflowNode,
  graph: WorkflowGraph,
  type?: ConnectionProposal['type'],
) {
  return validateConnection(
    { sourceId: source.id, targetId: target.id, sourceKind: source.kind, targetKind: target.kind, type },
    graph,
    findIn(graph),
  );
}

describe('workflow connection validation', () => {
  it('accepts a valid agent → output data edge with the data type', () => {
    const graph = graphWith(node('wfn_a', 'agent'), node('wfn_b', 'output'));
    const result = propose(graph.nodes[0]!, graph.nodes[1]!, graph);
    expect(result).toEqual({ ok: true, type: 'data' });
  });

  it('refuses a self-loop WITH a reason string', () => {
    const graph = graphWith(node('wfn_a', 'agent'));
    const result = propose(graph.nodes[0]!, graph.nodes[0]!, graph);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/cannot connect to itself/i);
      expect(result.code).toBe('SELF_LOOP');
    }
  });

  it('refuses edges INTO trigger nodes with a reason', () => {
    const graph = graphWith(node('wfn_a', 'agent'), node('wfn_t', 'trigger'));
    const result = propose(graph.nodes[0]!, graph.nodes[1]!, graph);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/trigger/i);
  });

  it('refuses edges FROM end nodes with a reason', () => {
    const graph = graphWith(node('wfn_e', 'end'), node('wfn_a', 'agent'));
    const result = propose(graph.nodes[0]!, graph.nodes[1]!, graph);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/end nodes produce no output/i);
  });

  it('refuses incompatible kinds (context_source → output) with a reason naming both', () => {
    const graph = graphWith(node('wfn_c', 'context_source'), node('wfn_o', 'output'));
    const result = propose(graph.nodes[0]!, graph.nodes[1]!, graph);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain('context sources');
      expect(result.reason).toContain('output nodes');
    }
  });

  it('refuses duplicate connections with a reason', () => {
    const a = node('wfn_a', 'agent');
    const b = node('wfn_o', 'output');
    const graph: WorkflowGraph = {
      nodes: [a, b],
      edges: [edge('wfe_1', 'wfn_a', 'wfn_o', 'data')],
    };
    const result = propose(a, b, graph);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/already connected/i);
  });

  it('refuses cycles with a circular-dependency reason', () => {
    const a = node('wfn_a', 'agent');
    const b = node('wfn_b', 'tool');
    const graph: WorkflowGraph = {
      nodes: [a, b],
      edges: [edge('wfe_1', 'wfn_a', 'wfn_b', 'data')],
    };
    const result = propose(b, a, graph); // b -> a closes the cycle
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/circular dependency/i);
  });

  it('refuses approval edges from non-gates and error edges into non-handlers', () => {
    const graph = graphWith(node('wfn_a', 'agent'), node('wfn_o', 'output'), node('wfn_x', 'exception_handler'));
    const approval = propose(graph.nodes[0]!, graph.nodes[1]!, graph, 'approval');
    expect(approval.ok).toBe(false);
    if (!approval.ok) expect(approval.reason).toMatch(/approval gates/i);

    const error = propose(graph.nodes[0]!, graph.nodes[1]!, graph, 'error');
    expect(error.ok).toBe(false);
    if (!error.ok) expect(error.reason).toMatch(/exception handler/i);

    const errorOk = propose(graph.nodes[0]!, graph.nodes[2]!, graph, 'error');
    expect(errorOk).toEqual({ ok: true, type: 'error' });
  });
});

describe('graph inspection', () => {
  it('flags a graph without a trigger and unconnected nodes', () => {
    const graph = graphWith(node('wfn_l', 'agent', 'Lonely'));
    const issues = inspectGraph(graph);
    expect(issues.some((i) => i.code === 'MISSING_INPUT')).toBe(true);
    expect(issues.some((i) => i.code === 'UNCONNECTED_NODE' && i.nodeId === 'wfn_l')).toBe(true);
  });

  it('passes a well-formed graph', () => {
    const graph: WorkflowGraph = {
      nodes: [node('wfn_t', 'trigger'), node('wfn_e', 'end')],
      edges: [edge('wfe_1', 'wfn_t', 'wfn_e', 'control')],
    };
    expect(inspectGraph(graph)).toHaveLength(0);
  });
});
