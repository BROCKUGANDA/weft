import type {
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeId,
} from '@weft/shared-types';
import { validateWorkflowGraph } from '../src/modules/workflows/validator';

function node(id: string, overrides: Record<string, unknown> = {}): WorkflowNode {
  return {
    id: `wfn_${id}`,
    kind: 'transform',
    name: id,
    position: { x: 0, y: 0, z: 0 },
    transformType: 'template',
    ...overrides,
  } as unknown as WorkflowNode;
}

function edge(source: string, target: string, overrides: Record<string, unknown> = {}): WorkflowEdge {
  return {
    id: `wfe_${source}_${target}`,
    sourceId: `wfn_${source}`,
    targetId: `wfn_${target}`,
    type: 'data',
    sourcePort: 'out',
    targetPort: 'in',
    validation: 'unchecked',
    version: 1,
    ...overrides,
  } as unknown as WorkflowEdge;
}

const versionId = 'wfv_01ARZ3NDEKTSV4RRFFQ69G5FAV';

describe('workflow graph validator', () => {
  it('accepts a small valid graph', () => {
    const graph: WorkflowGraph = {
      nodes: [node('a'), node('b', { kind: 'end' })],
      edges: [edge('a', 'b')],
    };
    const report = validateWorkflowGraph(versionId, graph);
    expect(report.workflowVersionId).toBe(versionId);
    expect(report.issues.filter((i) => i.code === 'CIRCULAR_DEPENDENCY')).toHaveLength(0);
  });

  it('reports cycles and points at the participating nodes', () => {
    const graph: WorkflowGraph = {
      nodes: [node('a'), node('b')],
      edges: [edge('a', 'b'), edge('b', 'a')],
    };
    const report = validateWorkflowGraph(versionId, graph);
    const cycles = report.issues.filter((i) => i.code === 'CIRCULAR_DEPENDENCY' || i.code === 'INVALID_CYCLE');
    expect(cycles.length).toBeGreaterThan(0);
    expect(cycles.some((i) => i.nodeId === 'wfn_a')).toBe(true);
  });

  it('reports an unconnected node', () => {
    const graph: WorkflowGraph = {
      nodes: [node('a'), node('b', { kind: 'end' }), node('orphan')],
      edges: [edge('a', 'b')],
    };
    expect(validateWorkflowGraph(versionId, graph).issues.some((i) => i.code === 'UNCONNECTED_NODE')).toBe(true);
  });

  it('rejects a self-loop', () => {
    const graph: WorkflowGraph = { nodes: [node('a')], edges: [edge('a', 'a')] };
    expect(validateWorkflowGraph(versionId, graph).valid).toBe(false);
  });

  it('flags an edge referencing a missing node as a broken reference', () => {
    const graph: WorkflowGraph = { nodes: [node('a')], edges: [edge('a', 'missing')] };
    expect(validateWorkflowGraph(versionId, graph).issues.some((i) => i.code === 'BROKEN_REFERENCE')).toBe(true);
  });

  it('flags invalid approval gate configuration', () => {
    const approvalGate = node('approval', {
      kind: 'approval_gate',
      requiredRole: '',
      requiredApprovals: 0,
      expiryMinutes: 0,
      bindToOperationFingerprint: false,
      allowedOperations: [],
    });
    const graph: WorkflowGraph = {
      nodes: [node('a'), approvalGate],
      edges: [edge('a', 'approval')],
    };
    const codes = validateWorkflowGraph(versionId, graph).issues.map((i) => i.code);
    expect(codes).toContain('INVALID_APPROVAL_CONFIG');
  });

  it('flags a tool that is unavailable in the supplied context', () => {
    const tool = node('tool', {
      kind: 'tool',
      toolDefinitionId: 'tool_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      requiredExecutionLevel: 'execute',
    });
    const graph: WorkflowGraph = { nodes: [node('a'), tool], edges: [edge('a', 'tool')] };
    const codes = validateWorkflowGraph(versionId, graph, {
      tools: [
        {
          toolId: 'tool_01ARZ3NDEKTSV4RRFFQ69G5FAV',
          available: false,
          requiresCredential: true,
          hasCredential: false,
          requiredExecutionLevel: 'execute',
          validVersionIds: [],
        },
      ],
    }).issues.map((i) => i.code);
    expect(codes).toContain('TOOL_UNAVAILABLE');
  });

  it('flags a tool that needs a credential the organization does not have', () => {
    const tool = node('tool', {
      kind: 'tool',
      toolDefinitionId: 'tool_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      toolVersionId: 'tlv_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      requiredExecutionLevel: 'observe',
    });
    const graph: WorkflowGraph = { nodes: [node('a'), tool], edges: [edge('a', 'tool')] };
    const codes = validateWorkflowGraph(versionId, graph, {
      tools: [
        {
          toolId: 'tool_01ARZ3NDEKTSV4RRFFQ69G5FAV',
          available: true,
          requiresCredential: true,
          hasCredential: false,
          requiredExecutionLevel: 'observe',
          validVersionIds: ['tlv_01ARZ3NDEKTSV4RRFFQ69G5FAV'],
        },
      ],
    }).issues.map((i) => i.code);
    expect(codes).toContain('MISSING_CREDENTIAL');
  });

  it('flags an excessive execution depth from the policy limits', () => {
    const nodes = [node('a'), node('b'), node('c', { kind: 'end' })];
    const graph: WorkflowGraph = { nodes, edges: [edge('a', 'b'), edge('b', 'c')] };
    const codes = validateWorkflowGraph(versionId, graph, { policy: { maxDepth: 2 } }).issues.map((i) => i.code);
    expect(codes).toContain('EXCESSIVE_DEPTH');
  });

  it('flags a tool whose required level exceeds the node grant', () => {
    const tool = node('tool', {
      kind: 'tool',
      toolDefinitionId: 'tool_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      toolVersionId: 'tlv_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      requiredExecutionLevel: 'observe',
    });
    const graph: WorkflowGraph = { nodes: [node('a'), tool], edges: [edge('a', 'tool')] };
    const codes = validateWorkflowGraph(versionId, graph, {
      tools: [
        {
          toolId: 'tool_01ARZ3NDEKTSV4RRFFQ69G5FAV',
          available: true,
          requiresCredential: false,
          hasCredential: false,
          requiredExecutionLevel: 'execute',
          validVersionIds: ['tlv_01ARZ3NDEKTSV4RRFFQ69G5FAV'],
        },
      ],
    }).issues.map((i) => i.code);
    expect(codes).toContain('MISSING_PERMISSION');
  });
});
