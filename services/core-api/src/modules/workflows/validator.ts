/**
 * The real WEFT workflow graph validator.
 *
 * Produces the shared `ValidationReport` using the canonical
 * `VALIDATION_CODES` from `@weft/shared-types`. Every issue points at the
 * spatial object it concerns (`nodeId` or `edgeId`); topology facts come from
 * `computeTopology`, never from a parallel implementation.
 */
import type {
  ExecutionLevel,
  ValidationIssue,
  ValidationReport,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
} from '@weft/shared-types';
import { EXECUTION_LEVEL_RANK, computeTopology } from '@weft/shared-types';

export interface ValidationToolEntry {
  toolId: string;
  available: boolean;
  requiresCredential: boolean;
  hasCredential: boolean;
  requiredExecutionLevel: ExecutionLevel;
  validVersionIds: string[];
}

export interface ValidationAgentEntry {
  agentId: string;
  versionId: string;
  exists: boolean;
}

export interface ValidationConnectorEntry {
  connectorId: string;
  provider: string;
  hasCredential: boolean;
}

export interface ValidationPolicyLimits {
  maxDepth?: number;
  maxBranches?: number;
  perRunUsdMax?: number;
  maxDelayMs?: number;
  maxCycleLength?: number;
  defaultExecutionLevel?: ExecutionLevel;
}

export interface ValidationContext {
  inputs?: Record<string, unknown>;
  policy?: ValidationPolicyLimits;
  tools?: ValidationToolEntry[];
  agents?: ValidationAgentEntry[];
  connectors?: ValidationConnectorEntry[];
}

const DEFAULT_LIMITS: Required<Omit<ValidationPolicyLimits, 'defaultExecutionLevel'>> = {
  maxDepth: 64,
  maxBranches: 16,
  perRunUsdMax: 1000,
  maxDelayMs: 3_600_000,
  maxCycleLength: 0,
};

/** Validate a workflow graph; never mutate the graph or the supplied context. */
export function validateWorkflowGraph(
  workflowVersionId: string,
  graph: WorkflowGraph,
  ctx: ValidationContext = {},
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const limits = { ...DEFAULT_LIMITS, ...ctx.policy };
  const nodes = graph.nodes ?? [];
  const edges = graph.edges ?? [];

  const error = (
    code: ValidationIssue['code'],
    message: string,
    nodeId?: string,
    edgeId?: string,
    details?: Record<string, unknown>,
  ): void => {
    issues.push({
      code,
      severity: 'error',
      message,
      ...(nodeId ? { nodeId: nodeId as ValidationIssue['nodeId'] } : {}),
      ...(edgeId ? { edgeId: edgeId as ValidationIssue['edgeId'] } : {}),
      ...(details ? { details } : {}),
    });
  };

  const nodeIndex = new Map<string, WorkflowNode>();
  for (const node of nodes) {
    if (nodeIndex.has(node.id)) {
      error('BROKEN_REFERENCE', `Duplicate node id ${node.id}`, node.id, undefined, { nodeId: node.id });
      continue;
    }
    nodeIndex.set(node.id, node);
  }

  const topology = computeTopology(graph);

  // ---------------------------------------------------------- broken edges
  const edgesBySource = new Map<string, WorkflowEdge[]>();
  const edgesByTarget = new Map<string, WorkflowEdge[]>();
  for (const edge of edges) {
    if (!nodeIndex.has(edge.sourceId) || !nodeIndex.has(edge.targetId)) {
      error('BROKEN_REFERENCE', `Edge ${edge.id} references an unknown object`, undefined, edge.id, {
        sourceId: edge.sourceId,
        targetId: edge.targetId,
      });
      continue;
    }
    if (edge.sourceId === edge.targetId) {
      error('INVALID_CYCLE', `Edge ${edge.id} connects node ${edge.sourceId} to itself`, edge.sourceId, edge.id);
    }
    edgesBySource.set(edge.sourceId, [...(edgesBySource.get(edge.sourceId) ?? []), edge]);
    edgesByTarget.set(edge.targetId, [...(edgesByTarget.get(edge.targetId) ?? []), edge]);
  }

  // ------------------------------------------------------------- topology
  for (const id of topology.cyclicNodeIds) {
    error('CIRCULAR_DEPENDENCY', `Node ${id} participates in a dependency cycle`, id);
  }
  if (topology.cyclicNodeIds.length > limits.maxCycleLength && limits.maxCycleLength > 0) {
    error(
      'CYCLE_POLICY',
      `Cycle length ${topology.cyclicNodeIds.length} exceeds the policy ceiling ${limits.maxCycleLength}`,
    );
  }
  if (topology.maxDepth > limits.maxDepth) {
    error('EXCESSIVE_DEPTH', `Workflow depth ${topology.maxDepth} exceeds the policy ceiling ${limits.maxDepth}`);
  }

  // --------------------------------------------------- node/edge presence
  for (const node of nodes) {
    const incoming = edgesByTarget.get(node.id) ?? [];
    const outgoing = edgesBySource.get(node.id) ?? [];

    if (node.kind !== 'trigger' && node.kind !== 'input' && incoming.length === 0 && nodes.length > 1) {
      error('UNCONNECTED_NODE', `Node ${node.id} has no incoming dependency`, node.id);
    }
    if (node.kind !== 'output' && node.kind !== 'end' && outgoing.length === 0 && nodes.length > 1) {
      error('UNCONNECTED_NODE', `Node ${node.id} has no outgoing path`, node.id);
    }

    if (node.kind === 'input' && ctx.inputs && !(node.id in ctx.inputs) && (node as { required?: boolean }).required !== false) {
      error('MISSING_INPUT', `Input ${node.id} has no supplied value`, node.id);
    }
    if (node.kind === 'output' || node.kind === 'end') {
      if (incoming.length === 0) error('MISSING_OUTPUT', `Terminal ${node.id} has no producing edge`, node.id);
    }

    if (node.kind === 'delay' && typeof (node as { durationMs?: unknown }).durationMs === 'number') {
      if ((node as { durationMs: number }).durationMs > limits.maxDelayMs) {
        error('RESOURCE_BUDGET_VIOLATION', `Delay on ${node.id} exceeds the policy ceiling`, node.id);
      }
    }

    if (node.kind === 'parallel_branch') {
      const branchCount = (node as { branchCount?: number }).branchCount ?? 0;
      if (branchCount < 2 || branchCount > limits.maxBranches) {
        error('INVALID_BRANCH', `Branch ${node.id} declares an invalid branch count ${branchCount}`, node.id);
      }
      const joinReachable = nodes.some((candidate) => candidate.kind === 'join' && topology.depths[candidate.id] !== undefined);
      if (!joinReachable) {
        error('MISSING_JOIN', `Parallel branch ${node.id} has no join node`, node.id);
      }
    }

    if (node.kind === 'join') {
      const strategy = (node as { strategy?: string }).strategy;
      if (!['all', 'any', 'count'].includes(strategy ?? '')) {
        error('INVALID_BRANCH', `Join ${node.id} has an invalid strategy`, node.id);
      }
      if (strategy === 'count' && typeof (node as { count?: unknown }).count !== 'number') {
        error('INVALID_BRANCH', `Join ${node.id} uses count strategy without a count`, node.id);
      }
    }

    if (node.kind === 'approval_gate') {
      const gate = node as {
        requiredRole?: string;
        requiredApprovals?: number;
        expiryMinutes?: number;
        bindToOperationFingerprint?: boolean;
        allowedOperations?: string[];
      };
      if (
        !gate.requiredRole ||
        !gate.requiredApprovals ||
        gate.requiredApprovals < 1 ||
        !gate.expiryMinutes ||
        gate.expiryMinutes < 1 ||
        gate.bindToOperationFingerprint !== true ||
        !Array.isArray(gate.allowedOperations) ||
        gate.allowedOperations.length === 0
      ) {
        error('INVALID_APPROVAL_CONFIG', `Approval gate ${node.id} is not safely configured`, node.id);
      }
    }

    if (node.kind === 'verification_gate') {
      const gate = node as { criteria?: string[]; verifierAgentId?: string };
      if (!gate.verifierAgentId || !Array.isArray(gate.criteria) || gate.criteria.length === 0) {
        error('INVALID_APPROVAL_CONFIG', `Verification gate ${node.id} has no verifier or criteria`, node.id);
      }
    }

    // Tool and agent references, credentials and permissions.
    const toolIds: string[] = [];
    if (node.kind === 'tool') toolIds.push((node as { toolDefinitionId?: string }).toolDefinitionId ?? '');
    if (node.kind === 'agent') toolIds.push(...((node as { toolIds?: string[] }).toolIds ?? []));
    const toolIndex = new Map((ctx.tools ?? []).map((tool) => [tool.toolId, tool]));

    for (const toolId of toolIds) {
      const tool = toolIndex.get(toolId);
      if (!tool || tool.available === false) {
        if (ctx.tools) {
          error('TOOL_UNAVAILABLE', `Tool ${toolId} required by node ${node.id} is not available`, node.id, undefined, { toolId });
        }
        continue;
      }
      if (tool.requiresCredential && !tool.hasCredential) {
        error('MISSING_CREDENTIAL', `Tool ${toolId} on node ${node.id} requires a connector credential`, node.id, undefined, { toolId });
      }
      const nodeLevel = (node as { requiredExecutionLevel?: ExecutionLevel }).requiredExecutionLevel ?? 'observe';
      if (EXECUTION_LEVEL_RANK[tool.requiredExecutionLevel] > EXECUTION_LEVEL_RANK[nodeLevel]) {
        error(
          'MISSING_PERMISSION',
          `Node ${node.id} grants ${nodeLevel} but tool ${toolId} requires ${tool.requiredExecutionLevel}`,
          node.id,
        );
      }
      if (ctx.tools && !tool.validVersionIds.includes((node as { toolVersionId?: string }).toolVersionId ?? '')) {
        error('VERSION_MISMATCH', `Tool version on node ${node.id} is not a known version`, node.id);
      }
    }

    if (node.kind === 'agent') {
      const agent = (node as { agentId?: string; agentVersionId?: string });
      if (ctx.agents) {
        const entry = ctx.agents.find((candidate) => candidate.versionId === agent.agentVersionId);
        if (!entry) {
          error('VERSION_MISMATCH', `Agent version on node ${node.id} is not a known version`, node.id);
        } else if (!entry.exists) {
          error('BROKEN_REFERENCE', `Node ${node.id} references unknown agent ${agent.agentId}`, node.id);
        }
      }
    }

    if (limits.defaultExecutionLevel && node.executionLevel) {
      if (EXECUTION_LEVEL_RANK[node.executionLevel] > EXECUTION_LEVEL_RANK[limits.defaultExecutionLevel]) {
        error('MISSING_PERMISSION', `Node ${node.id} requests ${node.executionLevel}, above the policy ceiling ${limits.defaultExecutionLevel}`, node.id);
      }
    }
  }

  // ------------------------------------------------------------ edge types
  for (const edge of edges) {
    const source = nodeIndex.get(edge.sourceId);
    const target = nodeIndex.get(edge.targetId);
    if (!source || !target) continue;

    const sourceSchema = source.outputSchema;
    const targetSchema = target.inputSchema;
    if (sourceSchema && targetSchema) {
      const sourceName = sourceSchema.name;
      const targetName = targetSchema.name;
      if (sourceName && targetName && sourceName !== targetName) {
        error(
          'INCOMPATIBLE_SCHEMA',
          `Edge ${edge.id} carries ${sourceName} into ${targetName}`,
          undefined,
          edge.id,
        );
      }
      if (sourceSchema.version && targetSchema.version && sourceSchema.version !== targetSchema.version) {
        error('VERSION_MISMATCH', `Edge ${edge.id} connects incompatible schema versions`, undefined, edge.id);
      }
    }

    if (edge.requiredExecutionLevel && nodeIndex.get(edge.sourceId)?.executionLevel) {
      const sourceLevel = nodeIndex.get(edge.sourceId)!.executionLevel!;
      if (EXECUTION_LEVEL_RANK[sourceLevel] < EXECUTION_LEVEL_RANK[edge.requiredExecutionLevel]) {
        error('MISSING_PERMISSION', `Edge ${edge.id} requires ${edge.requiredExecutionLevel} but its source grants ${sourceLevel}`, undefined, edge.id);
      }
    }
  }

  // ------------------------------------------------------ error handling
  const riskyKinds = new Set(['tool', 'agent', 'approval_gate', 'verification_gate']);
  const hasHandler = nodes.some((node) => node.kind === 'exception_handler');
  if (!hasHandler && nodes.some((node) => riskyKinds.has(node.kind))) {
    error('MISSING_ERROR_HANDLER', 'Workflow contains consequential nodes but no exception handler');
  }

  // ------------------------------------------------------ unreachable work
  if (topology.topologicalOrder) {
    const reachable = new Set(topology.topologicalOrder);
    for (const node of nodes) {
      if (!reachable.has(node.id)) {
        error('UNREACHABLE_NODE', `Node ${node.id} is unreachable from any trigger`, node.id);
      }
    }
  }

  const errors = issues.filter((issue) => issue.severity === 'error').length;
  return {
    workflowVersionId,
    valid: errors === 0,
    errors,
    warnings: issues.filter((issue) => issue.severity === 'warning').length,
    issues,
    checkedAt: new Date().toISOString(),
  };
}
