import { createHash } from 'node:crypto';
import type { EventEnvelope } from '@weft/event-protocol';
import type {
  ActivityOutput,
  ActivityPort,
  ApprovalOutcome,
  ApprovalRequestSpec,
  CheckpointStore,
  PolicySnapshot,
  RunContext,
  StepRequest,
  VerificationOutcome,
  WorkflowCheckpoint,
} from '@weft/workflow-engine';
import {
  ToolExecutor,
  ToolRegistry,
  ToolExecutionError,
  type ToolDefinition,
} from '@weft/connector-runtime';
import type { AgentNode, ToolNode, VerificationGateNode, WorkflowVersion } from '@weft/shared-types';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { redactSecrets } from '../../common/logger';
import type { TenantStore } from '../../repositories/store';
import { AgentsRepository } from '../agents/agents.repository';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import { CONNECTOR_CATALOG } from '../connectors/connector-catalog';
import { ToolRegistryService } from '../connectors/tool-registry.service';
import { SecretStore } from '../connectors/secret-store';
import { AuthorizationService } from '../policies/authorization.service';
import { RunEventStore } from './run-event-store';
import { RunsRepository, type CheckpointRecord } from './runs.repository';
import { AgentRuntimePort, toActivityError } from './agent-runtime.client';

/** Minimal realtime publish surface (satisfied by @weft/realtime-gateway Gateway). */
export interface GatewayLike {
  publish(envelope: EventEnvelope): Promise<void>;
}

/** Minimal gateway event-store surface used for replay seeding. */
export interface GatewayEventStoreLike {
  append(envelope: EventEnvelope): Promise<void>;
}

export interface RunnerAdapterDeps {
  store: TenantStore;
  agentRuntime: AgentRuntimePort;
  agents: AgentsRepository;
  runs: RunsRepository;
  events: RunEventStore;
  approvals: ApprovalsService;
  audit: AuditService;
  authorization: AuthorizationService;
  toolRegistryService: ToolRegistryService;
  secretStore: SecretStore;
  gateway: GatewayLike;
  gatewayEventStore: GatewayEventStoreLike;
}

/**
 * Durable checkpoint store over the TenantStore `workflow_checkpoints` table.
 * The owning organization is resolved from the run record at save time (the
 * engine's WorkflowCheckpoint carries no organization field).
 */
export class TenantStoreCheckpointStore implements CheckpointStore {
  constructor(
    private readonly store: TenantStore,
    private readonly runs: RunsRepository,
  ) {}

  private async organizationOf(runId: string): Promise<string> {
    const run = await this.runs.findAnyRun(runId);
    return run?.organizationId ?? '';
  }

  async save(checkpoint: WorkflowCheckpoint): Promise<void> {
    const organizationId = await this.organizationOf(checkpoint.runId);
    await this.store.put('workflow_checkpoints', {
      ...checkpoint,
      organizationId,
    });
  }

  async list(runId: string): Promise<WorkflowCheckpoint[]> {
    const organizationId = await this.organizationOf(runId);
    const rows = await this.store.list<WorkflowCheckpoint & { organizationId: string }>(
      'workflow_checkpoints',
      { organizationId: organizationId || '*', filters: { runId }, limit: 500 },
    );
    return rows.sort((a, b) => a.sequence - b.sequence);
  }

  async get(checkpointId: string): Promise<WorkflowCheckpoint | undefined> {
    const row = await this.store.getAny<WorkflowCheckpoint>('workflow_checkpoints', checkpointId);
    return row ?? undefined;
  }
}

/** Maps the core OrganizationPolicy onto the engine's PolicySnapshot. */
export async function resolvePolicySnapshot(
  authorization: AuthorizationService,
  organizationId: string,
): Promise<PolicySnapshot> {
  const policy = await authorization.activePolicy(organizationId);
  return {
    emergencyStop: policy.emergencyStop,
    defaultExecutionLevel: (policy.defaultExecutionLevel || 'observe') as PolicySnapshot['defaultExecutionLevel'],
    allowedToolIds: policy.allowedToolIds ?? [],
    deniedToolIds: policy.deniedToolIds ?? [],
    requireApprovalForLevel: {},
    budget: {
      perRunUsd: policy.budget.perRunUsd,
      dailyUsd: policy.budget.dailyUsd,
      monthlyUsd: policy.budget.monthlyUsd,
    },
  };
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function createActivityAdapters(deps: RunnerAdapterDeps): ActivityPort {
  let toolBundlePromise: Promise<{ registry: ToolRegistry; pythonToolIds: string[] }> | null = null;

  async function freshPolicyCheck(ctx: RunContext, toolId?: string): Promise<PolicySnapshot> {
    const snapshot = await resolvePolicySnapshot(deps.authorization, ctx.organizationId);
    if (snapshot.emergencyStop.active) {
      throw WeftException.policyBlocked(
        `Emergency stop is active${snapshot.emergencyStop.reason ? `: ${snapshot.emergencyStop.reason}` : ''}`,
      );
    }
    if (toolId) {
      if (snapshot.deniedToolIds.includes(toolId)) {
        throw WeftException.policyBlocked(`Tool ${toolId} is denied by policy`);
      }
      if (snapshot.allowedToolIds.length > 0 && !snapshot.allowedToolIds.includes(toolId)) {
        throw WeftException.policyBlocked(`Tool ${toolId} is not on the policy allowlist`);
      }
    }
    return snapshot;
  }

  async function buildToolBundle(): Promise<{ registry: ToolRegistry; pythonToolIds: string[] }> {
    if (!toolBundlePromise) {
      toolBundlePromise = (async () => {
        const registry = new ToolRegistry();
        // Catalog provider tools (connector gate; no backing handler is
        // registered for them here, so execution fails honestly TOOL-001).
        for (const entry of CONNECTOR_CATALOG) {
          for (const capability of entry.capabilities) {
            registry.register({
              id: capability.toolId,
              versionId: `catalog:${capability.toolId}`,
              description: capability.description,
              inputSchema: capability.inputSchema as Record<string, unknown>,
              outputSchema: capability.outputSchema as Record<string, unknown>,
              requiredExecutionLevel: capability.requiredExecutionLevel as ToolDefinition['requiredExecutionLevel'],
              risk: capability.risk as ToolDefinition['risk'],
              timeoutMs: 30_000,
              provider: entry.provider,
              ...(entry.requiresCredential ? { connectorId: entry.provider } : {}),
            });
          }
        }
        // Agent-runtime builtin tools (definitions served by the runtime):
        // registered so the connector gate can validate + audit them; the
        // handler below forwards execution to the runtime. A failed fetch
        // is NOT cached: the next invocation retries the runtime listing.
        const pythonTools = await deps.agentRuntime.listTools();
        for (const def of pythonTools) {
          registry.register({
            id: def.id,
            versionId: def.version,
            description: def.description,
            inputSchema: def.inputSchema,
            outputSchema: def.outputSchema,
            requiredExecutionLevel: def.requiredExecutionLevel,
            risk: def.risk,
            timeoutMs: def.timeoutMs,
            provider: def.provider,
          });
        }
        return { registry, pythonToolIds: pythonTools.map((t) => t.id) };
      })().catch((error) => {
        toolBundlePromise = null;
        throw error;
      });
    }
    return toolBundlePromise;
  }

  async function createToolExecutor(ctx: RunContext): Promise<{ executor: ToolExecutor; pythonToolIds: string[] }> {
    const { registry, pythonToolIds } = await buildToolBundle();
    const executor = new ToolExecutor(registry, {
      record: async (entry) => {
        await deps.audit.append(
          entry.organizationId,
          {
            actorId: ctx.createdBy,
            actorType: 'system',
            action: 'tool.executed',
            targetType: 'tool',
            targetId: entry.toolId,
            outcome: entry.state === 'failed' ? 'failure' : 'success',
            metadata: {
              runId: entry.runId,
              state: entry.state,
              durationMs: entry.durationMs,
              approved: entry.approved,
            },
          },
          ctx.correlationId,
        );
      },
    });
    // Python-backed builtin tools execute in the agent runtime behind this
    // gate; catalog provider tools have no handler (honest TOOL-001).
    for (const toolId of pythonToolIds) {
      executor.registerHandler(toolId, async (input, context) => {
        const snapshot = await resolvePolicySnapshot(deps.authorization, ctx.organizationId);
        const allowedToolIds =
          snapshot.allowedToolIds.length > 0 ? snapshot.allowedToolIds : pythonToolIds;
        const result = await deps.agentRuntime.invokeTool({
          toolId,
          toolInput: input,
          context: ctx,
          allowedToolIds,
          signal: context.signal,
        });
        if (result.error) {
          throw new ToolExecutionError(
            result.error.code as never,
            result.error.message,
            { retryable: result.error.retryable },
          );
        }
        return result.output;
      });
    }
    return { executor, pythonToolIds };
  }

  /** Creates the approval row for a gate and polls it to a decision. */
  async function waitOnApprovalRow(
    ctx: RunContext,
    spec: {
      nodeId: string;
      toolId: string;
      summary: string;
      fingerprint: string;
      requiredApprovals?: number;
      requiredRole?: string;
      arguments: Record<string, unknown>;
    },
    signal?: AbortSignal,
  ): Promise<ApprovalOutcome> {
    const policy = await deps.authorization.activePolicy(ctx.organizationId);
    const row = await deps.approvals.create(
      {
        organizationId: ctx.organizationId,
        runId: ctx.runId,
        nodeId: spec.nodeId,
        operation: {
          toolId: spec.toolId,
          summary: spec.summary,
          arguments: spec.arguments,
          fingerprint: spec.fingerprint,
        },
        requestedBy: ctx.createdBy,
        policyVersion: policy.version,
        ...(spec.requiredApprovals ? { requiredApprovals: spec.requiredApprovals } : {}),
        ...(spec.requiredRole ? { requiredRoles: [spec.requiredRole] } : {}),
      },
      ctx.correlationId,
    );
    for (;;) {
      if (signal?.aborted) return { decision: 'expired', approvals: [] };
      const current = await deps.approvals.get(ctx.organizationId, row.id).catch(() => row);
      if (current.state === 'approved') {
        return { decision: 'approved', approvals: current.approvals };
      }
      if (current.state === 'rejected' || current.state === 'cancelled') {
        return { decision: 'rejected', approvals: current.approvals };
      }
      if (current.state === 'expired' || current.expiresAt < new Date().toISOString()) {
        return { decision: 'expired', approvals: current.approvals };
      }
      await sleepWithAbort(25, signal).catch(() => undefined);
      if (signal?.aborted) return { decision: 'expired', approvals: [] };
    }
  }

  const adapters: ActivityPort = {
    async invokeAgent(ctx, node: AgentNode, input, signal) {
      try {
        await freshPolicyCheck(ctx);
      } catch (error) {
        return { output: null, costUsd: 0, tokens: 0, error: toActivityError(error) };
      }
      const version =
        (await deps.agents.findVersion(node.agentVersionId, ctx.organizationId)) ??
        (await deps.agents.findAnyVersion(node.agentVersionId));
      if (!version) {
        return {
          output: null,
          costUsd: 0,
          tokens: 0,
          error: {
            code: 'WEFT-AGENT-002',
            message: `Agent version ${node.agentVersionId} not found`,
            retryable: false,
          },
        };
      }
      try {
        return await deps.agentRuntime.runAgent({
          agentId: node.agentId,
          agentVersionId: node.agentVersionId,
          config: version.config,
          objective: node.description ?? node.name,
          input,
          context: ctx,
          signal,
        });
      } catch (error) {
        return { output: null, costUsd: 0, tokens: 0, error: toActivityError(error) };
      }
    },

    async invokeTool(ctx, node: ToolNode, input, signal) {
      const toolId = node.toolDefinitionId;
      try {
        const snapshot = await freshPolicyCheck(ctx, toolId);
        if (input === null || typeof input !== 'object' || Array.isArray(input)) {
          return {
            output: null,
            costUsd: 0,
            tokens: 0,
            error: { code: 'WEFT-TOOL-003', message: 'Tool input must be an object', retryable: false },
          };
        }
        const toolInput = input as Record<string, unknown>;
        const { executor, pythonToolIds } = await createToolExecutor(ctx);
        const hasCredential = await deps.toolRegistryService.hasCredential(toolId, ctx.organizationId);
        const permission = {
          organizationId: ctx.organizationId,
          allowedToolIds:
            snapshot.allowedToolIds.length > 0
              ? snapshot.allowedToolIds
              : [...pythonToolIds, ...catalogToolIds()],
          maxExecutionLevel: snapshot.defaultExecutionLevel,
          hasCredential,
        };
        const context = {
          organizationId: ctx.organizationId,
          runId: ctx.runId,
          agentId: ctx.createdBy,
          nodeId: node.id,
          correlationId: ctx.correlationId,
          signal,
        };
        const first = await executeTool(executor, toolId, node.toolVersionId, toolInput, permission, context);
        if (first.state === 'completed') {
          return { output: first.output ?? null, costUsd: 0, tokens: 0 };
        }
        if (first.state === 'failed') {
          return {
            output: null,
            costUsd: 0,
            tokens: 0,
            error: {
              code: first.error?.code ?? 'WEFT-TOOL-003',
              message: first.error?.message ?? 'Tool execution failed',
              retryable: true,
            },
          };
        }
        // waiting_for_approval: persist the row, wait for the human decision
        // bound to the executor's canonical fingerprint, then re-execute.
        const fingerprint = executor.fingerprintOf(toolInput);
        const outcome = await waitOnApprovalRow(
          ctx,
          {
            nodeId: node.id,
            toolId,
            summary: `Approve tool ${toolId} execution`,
            fingerprint,
            arguments: { toolInput },
          },
          signal,
        );
        if (outcome.decision !== 'approved') {
          return {
            output: null,
            costUsd: 0,
            tokens: 0,
            error: {
              code: 'WEFT-POLICY-001',
              message: `Tool approval ${outcome.decision}`,
              retryable: false,
            },
          };
        }
        const second = await executeTool(executor, toolId, node.toolVersionId, toolInput, permission, context, {
          approved: true,
          approvalFingerprint: fingerprint,
        });
        if (second.state === 'completed') {
          return { output: second.output ?? null, costUsd: 0, tokens: 0 };
        }
        return {
          output: null,
          costUsd: 0,
          tokens: 0,
          error: {
            code: second.error?.code ?? 'WEFT-TOOL-003',
            message: second.error?.message ?? 'Tool execution failed',
            retryable: true,
          },
        };
      } catch (error) {
        return { output: null, costUsd: 0, tokens: 0, error: toActivityError(error) };
      }
    },

    async verifyOutput(ctx, node: VerificationGateNode, payload, signal): Promise<VerificationOutcome> {
      const findings: string[] = [];
      if (payload === undefined || payload === null) {
        findings.push('verification payload is empty');
      }
      // Evidence citation check: every citation/source id referenced by the
      // payload must resolve to a stored payload reference of this run (or
      // to another id carried in the payload's own evidence list).
      const citations = collectCitationIds(payload);
      if (citations.length > 0) {
        const refs = await deps.store.list<{ id: string }>('payload_references', {
          organizationId: ctx.organizationId,
          filters: { runId: ctx.runId },
          limit: 500,
        });
        const known = new Set<string>(refs.map((r) => r.id));
        for (const citation of citations) {
          if (!known.has(citation) && !payloadEvidenceIds(payload).has(citation)) {
            findings.push(`citation ${citation} does not resolve to stored evidence`);
          }
        }
      }
      let costUsd = 0;
      let tokens = 0;
      if (node.verifierAgentId && findings.length === 0) {
        const verifierAgent =
          (await deps.agents.findAgent(node.verifierAgentId, ctx.organizationId)) ??
          (await deps.agents.findAnyAgent(node.verifierAgentId));
        const verifierVersionId = verifierAgent?.currentVersionId;
        const version = verifierVersionId
          ? ((await deps.agents.findVersion(verifierVersionId, ctx.organizationId)) ??
            (await deps.agents.findAnyVersion(verifierVersionId)))
          : undefined;
        if (!version) {
          findings.push(`verifier agent ${node.verifierAgentId} has no resolvable current version`);
        } else {
          try {
            const result = await deps.agentRuntime.runAgent({
              agentId: version.agentId,
              agentVersionId: version.id,
              config: version.config,
              objective: node.description ?? node.name,
              input: { verify: true, criteria: node.criteria, payload },
              context: ctx,
              signal,
            });
            costUsd = result.costUsd;
            tokens = result.tokens;
            if (result.output !== true && result.output !== 'passed') {
              findings.push('verifier agent did not pass the payload against the gate criteria');
            }
          } catch (error) {
            findings.push(toActivityError(error).message);
          }
        }
      }
      return { passed: findings.length === 0, findings, costUsd, tokens };
    },

    async waitForApproval(ctx, request: ApprovalRequestSpec, signal) {
      return waitOnApprovalRow(
        ctx,
        {
          nodeId: request.nodeId,
          toolId: request.allowedOperations[0] ?? request.nodeId,
          summary: request.summary,
          fingerprint: request.fingerprint,
          requiredApprovals: request.requiredApprovals,
          requiredRole: request.requiredRole,
          arguments: { executorApprovalId: request.approvalId, allowedOperations: request.allowedOperations },
        },
        signal,
      );
    },

    async waitDelay(_ctx, ms, signal) {
      await sleepWithAbort(ms, signal);
    },

    async persistPayload(ctx, node, value) {
      const serialized = JSON.stringify(value ?? null);
      const record = {
        id: `plr_${ulid()}`,
        organizationId: ctx.organizationId,
        runId: ctx.runId,
        storageKey: `payloads/${ctx.runId}/${node.id}`,
        contentType: 'application/json',
        byteSize: Buffer.byteLength(serialized, 'utf8'),
        redacted: false,
        sha256: createHash('sha256').update(serialized).digest('hex'),
        createdAt: new Date().toISOString(),
        content: redactSecrets(value) as unknown,
      };
      await deps.runs.insertPayload(record);
      return { payloadRef: record.id };
    },

    async recordEvent(ctx, envelope: EventEnvelope) {
      await deps.events.appendEnvelope(envelope);
      await deps.gatewayEventStore.append(envelope).catch(() => undefined);
      if (envelope.type === 'approval.requested') {
        await deps.runs
          .patchRun(ctx.runId, ctx.organizationId, { state: 'waiting_for_approval' })
          .catch(() => undefined);
      }
      await deps.gateway.publish(envelope);
    },

    async saveCheckpoint(ctx, checkpoint: WorkflowCheckpoint) {
      const run = await deps.runs.findRun(ctx.runId, ctx.organizationId);
      if (!run) return;
      const record: CheckpointRecord = {
        eventId: checkpoint.id,
        sequence: checkpoint.sequence,
        nodeId: checkpoint.nodeId,
        state: checkpoint.state,
        createdAt: checkpoint.capturedAt,
        inputsSnapshot: checkpoint.inputs,
      };
      const existing = run.checkpoints ?? [];
      if (existing.some((c) => c.eventId === record.eventId)) return;
      await deps.runs.patchRun(ctx.runId, ctx.organizationId, {
        checkpoints: [...existing, record],
      });
    },
  };

  return adapters;
}

function catalogToolIds(): string[] {
  const ids = new Set<string>();
  for (const entry of CONNECTOR_CATALOG) {
    for (const capability of entry.capabilities) ids.add(capability.toolId);
  }
  return [...ids];
}

/**
 * Executes through the connector gate, falling back to the latest registered
 * version when the workflow's pinned toolVersionId is not in the registry
 * (python builtin versions are semver strings, catalog versions are synthetic).
 */
async function executeTool(
  executor: ToolExecutor,
  toolId: string,
  versionId: string | undefined,
  input: Record<string, unknown>,
  permission: Parameters<ToolExecutor['execute']>[0]['permission'],
  context: Parameters<ToolExecutor['execute']>[1],
  extra?: { approved: boolean; approvalFingerprint: string },
) {
  try {
    return await executor.execute({ toolId, versionId, input, permission, ...extra }, context);
  } catch (error) {
    if (error instanceof ToolExecutionError && error.code === 'WEFT-GRAPH-003' && versionId !== undefined) {
      return executor.execute({ toolId, input, permission, ...extra }, context);
    }
    throw error;
  }
}

function collectCitationIds(payload: unknown): string[] {
  if (payload === null || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  const out: string[] = [];
  for (const key of ['citations', 'evidence', 'sources'] as const) {
    const value = record[key];
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (typeof item === 'string') out.push(item);
      else if (item !== null && typeof item === 'object') {
        const itemRecord = item as Record<string, unknown>;
        const sourceId = itemRecord.sourceId ?? itemRecord.id ?? itemRecord.source;
        if (typeof sourceId === 'string') out.push(sourceId);
      }
    }
  }
  return out;
}

function payloadEvidenceIds(payload: unknown): Set<string> {
  const ids = new Set<string>();
  if (payload === null || typeof payload !== 'object') return ids;
  const record = payload as Record<string, unknown>;
  const evidence = record.evidence;
  if (Array.isArray(evidence)) {
    for (const item of evidence) {
      if (item !== null && typeof item === 'object') {
        const itemRecord = item as Record<string, unknown>;
        const id = itemRecord.id ?? itemRecord.sourceId;
        if (typeof id === 'string') ids.add(id);
      }
    }
  }
  return ids;
}

/** Resolves a published core workflow version into the engine's WorkflowVersion shape. */
export async function loadEngineWorkflowVersion(
  store: TenantStore,
  workflowVersionId: string,
): Promise<WorkflowVersion> {
  const version = await store.getAny<{
    id: string;
    workflowId: string;
    organizationId: string;
    status: string;
    graph: WorkflowVersion['graph'];
    contentHash: string;
  }>('workflow_versions', workflowVersionId);
  if (!version) {
    throw new Error(`WEFT-GRAPH-002: workflow version ${workflowVersionId} not found`);
  }
  const definition = await store.getAny<{ id: string; workspaceId: string; organizationId: string }>(
    'workflow_definitions',
    version.workflowId,
  );
  if (!definition || definition.organizationId !== version.organizationId) {
    throw new Error(`WEFT-GRAPH-003: workflow definition for version ${workflowVersionId} not found`);
  }
  return {
    id: version.id as never,
    definitionId: version.workflowId as never,
    workspaceId: definition.workspaceId as never,
    status: version.status as WorkflowVersion['status'],
    graph: version.graph,
    contentHash: version.contentHash,
  } as unknown as WorkflowVersion;
}
