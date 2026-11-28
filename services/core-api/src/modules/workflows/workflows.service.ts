import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { WorkflowGraph, WorkflowNode } from '@weft/shared-types';
import type { saveWorkflowSchema } from '@weft/validation-schemas';
import { WORKFLOW_NODE_KINDS, EDGE_TYPES } from '@weft/shared-types';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { ToolRegistryService, type ResolvedTool } from '../connectors/tool-registry.service';
import {
  bundleSignature,
  graphContentHash,
  WorkflowsRepository,
  WorkflowDefinitionRecord,
  WorkflowVersionRecord,
  type SignedBundle,
} from './workflows.repository';
import {
  validateWorkflowGraph,
  type ValidationAgentEntry,
  type ValidationToolEntry,
} from './validator';
import type { ValidationReport } from '@weft/shared-types';

type SaveWorkflowInput = z.infer<typeof saveWorkflowSchema>;

export interface WorkflowDiff {
  workflowIdA: string;
  workflowVersionIdA: string;
  workflowVersionIdB: string;
  addedNodes: string[];
  removedNodes: string[];
  changedNodes: string[];
  addedEdges: string[];
  removedEdges: string[];
  changedEdges: string[];
  contentHashA: string;
  contentHashB: string;
  sameContent: boolean;
}

export const WEFT_AGENT_LOOKUP = 'WEFT_AGENT_LOOKUP';

export interface AgentLookup {
  listAgentVersions(organizationId: string): Promise<Array<{ agentId: string; versionId: string; exists: boolean }>>;
}

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly repository: WorkflowsRepository,
    private readonly workspaces: WorkspacesService,
    private readonly tools: ToolRegistryService,
    private readonly audit: AuditService,
    @Inject(WEFT_AGENT_LOOKUP) private readonly agentLookup?: AgentLookup,
  ) {}

  async listDefinitions(organizationId: string, page: PageRequest): Promise<PageResult<WorkflowDefinitionRecord>> {
    return this.repository.listDefinitions(organizationId, page);
  }

  async getDefinition(organizationId: string, workflowId: string): Promise<WorkflowDefinitionRecord> {
    const anyDefinition = await this.repository.findAnyDefinition(workflowId);
    if (!anyDefinition) {
      throw WeftException.notFound(`Workflow ${workflowId} not found`, 'WEFT-GRAPH-002');
    }
    if (anyDefinition.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anyDefinition;
  }

  async createVersion(
    tenant: { organizationId: string; userId: string },
    input: SaveWorkflowInput,
    existingDefinitionId?: string,
    correlationId?: string,
  ): Promise<WorkflowVersionRecord> {
    await this.workspaces.requireWorkspace(tenant.organizationId, input.workspaceId);

    let definition: WorkflowDefinitionRecord | null = null;
    if (existingDefinitionId) {
      definition = await this.getDefinition(tenant.organizationId, existingDefinitionId);
      if (input.baseRevision !== undefined && input.baseRevision !== definition.revision) {
        throw WeftException.conflict(
          'Stale write: the workflow definition changed since your edit',
          'WEFT-SYNC-001',
          { serverRevision: definition.revision, clientRevision: input.baseRevision },
          'Refetch the workflow definition and reapply the change',
        );
      }
    }

    const now = new Date().toISOString();
    const workflowId = definition?.id ?? `wfd_${ulid()}`;
    const versionId = `wfv_${ulid()}`;
    const versionNumber = definition
      ? (await this.repository.listVersions(workflowId, tenant.organizationId, { limit: 1 })).items[0]?.version ?? 0
      : 0;
    const graph = input.graph as unknown as WorkflowGraph;
    const contentHash = graphContentHash(graph);

    if (!definition) {
      definition = await this.repository.insertDefinition({
        id: workflowId,
        organizationId: tenant.organizationId,
        workspaceId: input.workspaceId,
        name: input.name,
        createdBy: tenant.userId,
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });
    }

    const version: WorkflowVersionRecord = {
      id: versionId,
      organizationId: tenant.organizationId,
      workflowId,
      version: versionNumber + 1,
      status: 'draft',
      graph,
      contentHash,
      createdAt: now,
      createdBy: tenant.userId,
      ...(input.notes ? { notes: input.notes } : {}),
    };
    await this.repository.insertVersion(version);
    await this.repository.patchDefinition(workflowId, tenant.organizationId, {
      currentVersionId: versionId,
      updatedAt: now,
      revision: definition.revision + 1,
    });

    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: definition ? 'workflow.version_saved' : 'workflow.created',
      targetType: 'workflow',
      targetId: workflowId,
      outcome: 'success',
      metadata: { versionId, version: version.version, contentHash },
    }, correlationId);
    return version;
  }

  async getVersion(organizationId: string, workflowVersionId: string): Promise<WorkflowVersionRecord> {
    const anyVersion = await this.repository.findAnyVersion(workflowVersionId);
    if (!anyVersion) {
      throw WeftException.notFound(`Workflow version ${workflowVersionId} not found`, 'WEFT-GRAPH-002');
    }
    if (anyVersion.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anyVersion;
  }

  async listVersions(organizationId: string, workflowId: string, page: PageRequest): Promise<PageResult<WorkflowVersionRecord>> {
    await this.getDefinition(organizationId, workflowId);
    return this.repository.listVersions(workflowId, organizationId, page);
  }

  async validateVersion(organizationId: string, workflowVersionId: string): Promise<ValidationReport> {
    const version = await this.getVersion(organizationId, workflowVersionId);
    const context = await this.buildValidationContext(organizationId, this.agentLookup);
    return validateWorkflowGraph(workflowVersionId, version.graph, context);
  }

  /** Builds the tool/agent registries for validation from live tenant data. */
  private async buildValidationContext(organizationId: string, agentLookup?: AgentLookup): Promise<{
    tools: ValidationToolEntry[];
    agents: ValidationAgentEntry[];
  }> {
    const toolIds = await this.tools.availableToolIds(organizationId);
    const tools: ValidationToolEntry[] = [];
    for (const toolId of toolIds) {
      const resolved: ResolvedTool | undefined = await this.tools.resolve(toolId, organizationId);
      if (!resolved) continue;
      tools.push({
        toolId,
        available: true,
        requiresCredential: resolved.requiresCredential,
        hasCredential: await this.tools.hasCredential(toolId, organizationId),
        requiredExecutionLevel: resolved.capability.requiredExecutionLevel as ValidationToolEntry['requiredExecutionLevel'],
        validVersionIds: [`tlv_current_${toolId}`],
      });
    }
    let agents: ValidationAgentEntry[] = [];
    if (agentLookup) {
      agents = await agentLookup.listAgentVersions(organizationId);
    }
    return { tools, agents };
  }

  async publishVersion(
    tenant: { organizationId: string; userId: string },
    workflowVersionId: string,
    correlationId?: string,
  ): Promise<WorkflowVersionRecord> {
    const version = await this.getVersion(tenant.organizationId, workflowVersionId);
    const report = validateWorkflowGraph(workflowVersionId, version.graph, await this.buildValidationContext(tenant.organizationId, this.agentLookup));
    if (!report.valid) {
      throw WeftException.invalid(
        `Workflow version cannot be published: ${report.errors} validation error(s)`,
        'WEFT-GRAPH-001',
        { issues: report.issues },
      );
    }
    await this.repository.patchVersion(workflowVersionId, tenant.organizationId, {
      status: 'published',
      publishedAt: new Date().toISOString(),
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'workflow.version_published',
      targetType: 'workflow_version',
      targetId: workflowVersionId,
      outcome: 'success',
      metadata: { contentHash: version.contentHash },
    }, correlationId);
    const updated = await this.getVersion(tenant.organizationId, workflowVersionId);
    return updated;
  }

  async exportBundle(organizationId: string, workflowVersionId: string): Promise<SignedBundle> {
    const version = await this.getVersion(organizationId, workflowVersionId);
    return {
      format: 'weft.workflow.bundle',
      version: 1,
      workflowVersionId: version.id,
      contentHash: version.contentHash,
      signature: bundleSignature(version.id, version.contentHash),
      exportedAt: new Date().toISOString(),
      graph: version.graph,
    };
  }

  async importBundle(
    tenant: { organizationId: string; userId: string },
    bundle: SignedBundle,
    correlationId?: string,
  ): Promise<WorkflowVersionRecord> {
    if (bundle.format !== 'weft.workflow.bundle' || bundle.version !== 1) {
      throw WeftException.invalid('Unsupported workflow bundle format', 'WEFT-GRAPH-001');
    }
    const expectedSignature = bundleSignature(bundle.workflowVersionId, bundle.contentHash);
    if (expectedSignature !== bundle.signature) {
      throw WeftException.invalid('Workflow bundle signature verification failed', 'WEFT-GRAPH-001', {
        workflowVersionId: bundle.workflowVersionId,
      });
    }
    if (graphContentHash(bundle.graph) !== bundle.contentHash) {
      throw WeftException.invalid('Workflow bundle content hash mismatch', 'WEFT-GRAPH-001');
    }
    // Compatibility checks against the shared vocabulary.
    const problems: string[] = [];
    for (const node of bundle.graph.nodes) {
      if (!WORKFLOW_NODE_KINDS.includes(node.kind)) {
        problems.push(`Unknown node kind ${String((node as WorkflowNode).kind)} on ${node.id}`);
      }
    }
    for (const edge of bundle.graph.edges) {
      if (!EDGE_TYPES.includes(edge.type)) {
        problems.push(`Unknown edge type ${String(edge.type)} on ${edge.id}`);
      }
    }
    if (problems.length > 0) {
      throw WeftException.invalid('Workflow bundle contains incompatible constructs', 'WEFT-GRAPH-001', { problems });
    }
    const report = validateWorkflowGraph(bundle.workflowVersionId, bundle.graph);
    if (!report.valid) {
      throw WeftException.invalid('Imported workflow failed validation', 'WEFT-GRAPH-001', { issues: report.issues });
    }
    return this.createVersion(
      tenant,
      {
        workspaceId: (bundle as SignedBundle & { workspaceId?: string }).workspaceId ?? (await this.requireFirstWorkspace(tenant.organizationId)).id,
        name: `Imported ${bundle.workflowVersionId}`,
        graph: bundle.graph as unknown as SaveWorkflowInput['graph'],
        notes: `Imported from bundle ${bundle.workflowVersionId}`,
      },
      undefined,
      correlationId,
    );
  }

  async compareVersions(organizationId: string, versionIdA: string, versionIdB: string): Promise<WorkflowDiff> {
    const versionA = await this.getVersion(organizationId, versionIdA);
    const versionB = await this.getVersion(organizationId, versionIdB);
    const nodesA = new Map(versionA.graph.nodes.map((n) => [n.id, n]));
    const nodesB = new Map(versionB.graph.nodes.map((n) => [n.id, n]));
    const edgesA = new Map(versionA.graph.edges.map((e) => [e.id, e]));
    const edgesB = new Map(versionB.graph.edges.map((e) => [e.id, e]));

    const changedNodes = [...nodesA.keys()].filter((id) => {
      const a = nodesA.get(id)!;
      const b = nodesB.get(id);
      return b && JSON.stringify(a) !== JSON.stringify(b);
    });
    const changedEdges = [...edgesA.keys()].filter((id) => {
      const a = edgesA.get(id)!;
      const b = edgesB.get(id);
      return b && JSON.stringify(a) !== JSON.stringify(b);
    });

    return {
      workflowIdA: versionA.workflowId,
      workflowVersionIdA: versionA.id,
      workflowVersionIdB: versionB.id,
      addedNodes: [...nodesB.keys()].filter((id) => !nodesA.has(id)),
      removedNodes: [...nodesA.keys()].filter((id) => !nodesB.has(id)),
      changedNodes,
      addedEdges: [...edgesB.keys()].filter((id) => !edgesA.has(id)),
      removedEdges: [...edgesA.keys()].filter((id) => !edgesB.has(id)),
      changedEdges,
      contentHashA: versionA.contentHash,
      contentHashB: versionB.contentHash,
      sameContent: versionA.contentHash === versionB.contentHash,
    };
  }

  private async requireFirstWorkspace(organizationId: string): Promise<{ id: string }> {
    const workspaces = await this.workspaces.list(organizationId, { limit: 1 });
    if (workspaces.items.length === 0) {
      throw WeftException.notFound('No workspace available for import', 'WEFT-DATA-002');
    }
    return workspaces.items[0]!;
  }
}

export type { ValidationReport, WorkflowNode };
