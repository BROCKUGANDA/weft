/**
 * Shared test scaffolding: graph builders, a recording activity port, and a
 * runner factory. No external services — everything is in-process.
 */

import { ID_PREFIXES } from '@weft/shared-types';
import type {
  AgentNode,
  AgentVersionId,
  ApprovalGateNode,
  ConditionNode,
  ExceptionHandlerNode,
  InputNode,
  OutputNode,
  ToolNode,
  ToolDefinitionId,
  ToolVersionId,
  TriggerNode,
  WorkflowEdge,
  WorkflowNode,
  WorkflowVersion,
  ParallelBranchNode,
  JoinNode,
  EndNode,
  RetryNode,
  TransformNode,
} from '@weft/shared-types';
import { ulid } from '../src/ids.ts';
import type { ActivityPort, ApprovalOutcome, RunContext } from '../src/types.ts';
import { InMemoryWorkflowRunner } from '../src/in-memory-runner.ts';
import type { InMemoryRunnerOptions } from '../src/in-memory-runner.ts';
import type { PolicySnapshot } from '../src/types.ts';
import { defaultPolicySnapshot } from '../src/policy/policy-guard.ts';

const POSITION = { x: 0, y: 0, z: 0 };

function mint(kind: keyof typeof ID_PREFIXES): string {
  return `${ID_PREFIXES[kind]}_${ulid()}`;
}

export function nodeSuffix(): string {
  return ulid();
}

export function baseFields(name: string) {
  return { id: mint('workflowNode') as never, name, position: POSITION } as const;
}
export function triggerNode(name = 'trigger', triggerType: TriggerNode['triggerType'] = 'manual'): TriggerNode {
  return { ...baseFields(name), kind: 'trigger', triggerType };
}

export function inputNode(name: string, options: Partial<InputNode> = {}): InputNode {
  return { ...baseFields(name), kind: 'input', required: true, ...options };
}

export function outputNode(name: string, format: OutputNode['format'] = 'json'): OutputNode {
  return { ...baseFields(name), kind: 'output', format };
}

export function endNode(name = 'end', outcome: EndNode['outcome'] = 'success'): EndNode {
  return { ...baseFields(name), kind: 'end', outcome };
}

export function agentNode(name: string, options: Partial<AgentNode> = {}): AgentNode {
  return {
    ...baseFields(name),
    kind: 'agent',
    agentId: `${ID_PREFIXES['agent']}_${ulid()}` as never,
    agentVersionId: `${ID_PREFIXES['agentVersion']}_${ulid()}` as AgentVersionId,
    toolIds: [],
    ...options,
  };
}

export function toolNode(
  name: string,
  options: Partial<ToolNode> = {},
): ToolNode {
  return {
    ...baseFields(name),
    kind: 'tool',
    toolDefinitionId: `${ID_PREFIXES['toolDefinition']}_${ulid()}` as ToolDefinitionId,
    toolVersionId: `${ID_PREFIXES['toolVersion']}_${ulid()}` as ToolVersionId,
    requiredExecutionLevel: 'execute',
    ...options,
  };
}

export function conditionNode(name: string, expression: string): ConditionNode {
  return {
    ...baseFields(name),
    kind: 'condition',
    expression,
    trueLabel: 'true',
    falseLabel: 'false',
  };
}

export function parallelNode(name: string, branchCount: number): ParallelBranchNode {
  return { ...baseFields(name), kind: 'parallel_branch', branchCount };
}

export function joinNode(name: string, strategy: JoinNode['strategy'], count?: number): JoinNode {
  return { ...baseFields(name), kind: 'join', strategy, count };
}

export function retryNode(
  name: string,
  options: Partial<RetryNode> = {},
): RetryNode {
  return {
    ...baseFields(name),
    kind: 'retry',
    backoff: 'exponential',
    initialDelayMs: 100,
    maxAttempts: 3,
    backoffFactor: 2,
    ...options,
  };
}

export function exceptionHandlerNode(
  name: string,
  options: Partial<ExceptionHandlerNode> = {},
): ExceptionHandlerNode {
  return {
    ...baseFields(name),
    kind: 'exception_handler',
    handlesKinds: ['tool', 'agent'],
    action: 'notify',
    ...options,
  };
}

export function approvalGateNode(
  name: string,
  options: Partial<ApprovalGateNode> = {},
): ApprovalGateNode {
  return {
    ...baseFields(name),
    kind: 'approval_gate',
    requiredRole: 'reviewer',
    requiredApprovals: 1,
    expiryMinutes: 0,
    bindToOperationFingerprint: true,
    allowedOperations: ['deploy'],
    ...options,
  };
}

export function transformNode(name: string, mapping: Record<string, string>): TransformNode {
  return { ...baseFields(name), kind: 'transform', transformType: 'map', mapping };
}

export function edge(
  source: WorkflowNode,
  target: WorkflowNode,
  options: Partial<Omit<WorkflowEdge, 'id' | 'sourceId' | 'targetId'>> = {},
): WorkflowEdge {
  return {
    id: `${ID_PREFIXES['workflowEdge']}_${ulid()}` as never,
    sourceId: source.id,
    targetId: target.id,
    type: options.type ?? 'data',
    sourcePort: options.sourcePort ?? 'out',
    targetPort: options.targetPort ?? 'in',
    validation: 'valid',
    version: 1,
    ...options,
  };
}

export function chain(...nodes: WorkflowNode[]): WorkflowEdge[] {
  const edges: WorkflowEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    edges.push(edge(nodes[i]!, nodes[i + 1]!));
  }
  return edges;
}

export function makeVersion(nodes: WorkflowNode[], edges: WorkflowEdge[], notes?: string): WorkflowVersion {
  return {
    id: mint('workflowVersion') as never,
    definitionId: mint('workflowDefinition') as never,
    workspaceId: mint('workspace') as never,
    version: 1,
    status: 'published',
    graph: { nodes, edges },
    contentHash: `hash-${ulid()}`,
    createdAt: new Date().toISOString(),
    createdBy: 'tester',
    publishedAt: new Date().toISOString(),
    notes,
  };
}

// ---------------------------------------------------------------------------
// Recording activity port
// ---------------------------------------------------------------------------

export type ActivityBehavior = (input: unknown, call: number) => Promise<unknown> | unknown;

export class RecordingActivities implements ActivityPort {
  readonly agentCalls: Array<{ nodeId: string; input: unknown }> = [];
  readonly toolCalls: Array<{ nodeId: string; input: unknown }> = [];
  readonly delays: number[] = [];
  readonly approvals: Array<{ nodeId: string; fingerprint: string; expiryMs: number }> = [];
  readonly persisted: Array<{ nodeId: string; value: unknown }> = [];
  readonly recordedEvents: number[] = [];
  costPerCall = { costUsd: 0.01, tokens: 10 };
  agentBehaviors = new Map<string, ActivityBehavior>();
  toolBehaviors = new Map<string, ActivityBehavior>();
  toolCallCounts = new Map<string, number>();
  agentCallCounts = new Map<string, number>();
  verifyResults = new Map<string, { passed: boolean; findings: string[] }>();
  approvalOutcomes = new Map<string, ApprovalOutcome>();

  private async runBehavior(
    behaviors: Map<string, ActivityBehavior>,
    counters: Map<string, number>,
    nodeId: string,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const call = (counters.get(nodeId) ?? 0) + 1;
    counters.set(nodeId, call);
    const behavior = behaviors.get(nodeId);
    if (!behavior) return { value: 'ok', call };
    const result = behavior(input, call);
    if (signal === undefined) return result;
    return new Promise<unknown>((resolve, reject) => {
      const onAbort = () => reject(new Error('run cancelled while activity in flight'));
      if (signal.aborted) {
        reject(new Error('run cancelled while activity in flight'));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(result).then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (error: unknown) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        },
      );
    });
  }

  async invokeAgent(
    ctx: RunContext,
    node: AgentNode,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<import('../src/types.ts').ActivityOutput> {
    void ctx;
    this.agentCalls.push({ nodeId: node.id, input });
    const output = await this.runBehavior(this.agentBehaviors, this.agentCallCounts, node.id, input, signal);
    if (output instanceof Error) {
      return {
        output: undefined,
        ...this.costPerCall,
        error: { code: 'WEFT-AGENT-001', message: output.message, retryable: true, errorClass: 'provider_error' },
      };
    }
    return { output, ...this.costPerCall };
  }

  async invokeTool(
    ctx: RunContext,
    node: ToolNode,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<import('../src/types.ts').ActivityOutput> {
    void ctx;
    this.toolCalls.push({ nodeId: node.id, input });
    const output = await this.runBehavior(this.toolBehaviors, this.toolCallCounts, node.id, input, signal);
    if (output instanceof Error) {
      return {
        output: undefined,
        ...this.costPerCall,
        error: { code: 'WEFT-TOOL-003', message: output.message, retryable: true, errorClass: 'tool_failure' },
      };
    }
    return { output, ...this.costPerCall };
  }

  async verifyOutput(
    ctx: RunContext,
    node: import('@weft/shared-types').VerificationGateNode,
    payload: unknown,
  ): Promise<{ passed: boolean; findings: string[] }> {
    void ctx;
    void payload;
    return this.verifyResults.get(node.id) ?? { passed: true, findings: [] };
  }

  async waitForApproval(
    ctx: RunContext,
    request: { nodeId: string; fingerprint: string; expiryMs: number },
  ): Promise<ApprovalOutcome> {
    void ctx;
    this.approvals.push({ nodeId: request.nodeId, fingerprint: request.fingerprint, expiryMs: request.expiryMs });
    const preset = this.approvalOutcomes.get(request.nodeId);
    if (preset) return preset;
    // Block until the runner resolves it through decideApproval.
    return new Promise<ApprovalOutcome>(() => {});
  }

  async waitDelay(ctx: RunContext, ms: number): Promise<void> {
    void ctx;
    this.delays.push(ms);
  }

  async persistPayload(ctx: RunContext, node: WorkflowNode, value: unknown): Promise<{ payloadRef: string }> {
    void ctx;
    this.persisted.push({ nodeId: node.id, value });
    return { payloadRef: `plr_test_${ulid()}` };
  }

  async recordEvent(ctx: RunContext, envelope: { sequence: number }): Promise<void> {
    void ctx;
    this.recordedEvents.push(envelope.sequence);
  }
}

// ---------------------------------------------------------------------------
// Runner factory
// ---------------------------------------------------------------------------

export function createRunner(options: {
  versions: WorkflowVersion[];
  activities: ActivityPort;
  policy?: Partial<PolicySnapshot> | ((snapshot: PolicySnapshot) => PolicySnapshot);
  checkpoints?: InMemoryRunnerOptions['checkpoints'];
}): { runner: InMemoryWorkflowRunner; policyCalls: PolicySnapshot[] } {
  const policyCalls: PolicySnapshot[] = [];
  const policy = (snapshot: PolicySnapshot): PolicySnapshot => {
    const applied =
      typeof options.policy === 'function'
        ? options.policy(snapshot)
        : { ...snapshot, ...(options.policy ?? {}) };
    policyCalls.push(applied);
    return applied;
  };
  // Test base policy: tools execute only when allow-listed (current guard
  // semantics), so allow every tool id present in the fixture graphs.
  const fixtureToolIds = [
    ...new Set(
      options.versions.flatMap((version) =>
        version.graph.nodes
          .filter((node) => node.kind === 'tool')
          .map((node) => (node as { toolDefinitionId: string }).toolDefinitionId),
      ),
    ),
  ];
  const baseSnapshot = defaultPolicySnapshot({
    defaultExecutionLevel: 'execute',
    allowedToolIds: fixtureToolIds,
  });
  const runner = new InMemoryWorkflowRunner({
    loadWorkflowVersion: async (id) => {
      const version = options.versions.find((candidate) => candidate.id === id);
      if (!version) throw new Error(`version not found: ${id}`);
      return version;
    },
    activities: options.activities,
    policy: () => policy(baseSnapshot),
    checkpoints: options.checkpoints,
  });
  return { runner, policyCalls };
}

export function startRequest(version: WorkflowVersion, inputs: Record<string, unknown> = {}) {
  return {
    workflowVersionId: version.id,
    organizationId: `${ID_PREFIXES['organization']}_${ulid()}` as never,
    workspaceId: version.workspaceId,
    mode: 'authorized' as const,
    inputs,
    createdBy: 'tester',
    budget: { maxCostUsd: 100, warnAtPercent: 80, maxTokens: 100000 },
  };
}

export async function waitFor(
  predicate: () => boolean,
  timeoutMs = 2000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
}
