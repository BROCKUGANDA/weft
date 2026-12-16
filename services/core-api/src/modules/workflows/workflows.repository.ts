import { Inject, Injectable } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import type { WorkflowEdge, WorkflowGraph, WorkflowNode, WorkflowVersion } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { resolveJwtSecret } from '../../common/token.service';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface WorkflowDefinitionRecord {
  id: string;
  organizationId: string;
  workspaceId: string;
  name: string;
  currentVersionId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

export interface WorkflowVersionRecord {
  id: string;
  organizationId: string;
  workflowId: string;
  version: number;
  status: 'draft' | 'published' | 'deprecated';
  graph: WorkflowGraph;
  contentHash: string;
  createdAt: string;
  createdBy: string;
  publishedAt?: string;
  notes?: string;
}

export function graphContentHash(graph: WorkflowGraph): string {
  const canonical = {
    nodes: [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id)),
    edges: [...graph.edges].sort((a, b) => a.id.localeCompare(b.id)),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function bundleSignature(workflowVersionId: string, contentHash: string): string {
  // Fail-closed like the JWT secret: explicit bundle secret, else the
  // (min-32-chars) JWT secret, else the same throw — never a dev default.
  const secret = process.env.WEFT_BUNDLE_SECRET ?? resolveJwtSecret();
  return createHmac('sha256', secret).update(`${workflowVersionId}:${contentHash}`).digest('hex');
}

export interface SignedBundle {
  format: 'weft.workflow.bundle';
  version: 1;
  workflowVersionId: string;
  contentHash: string;
  signature: string;
  exportedAt: string;
  graph: WorkflowGraph;
}

@Injectable()
export class WorkflowsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insertDefinition(record: WorkflowDefinitionRecord): Promise<WorkflowDefinitionRecord> {
    await this.store.put('workflow_definitions', record);
    return record;
  }

  async findDefinition(id: string, organizationId: string): Promise<WorkflowDefinitionRecord | null> {
    return this.store.get<WorkflowDefinitionRecord>('workflow_definitions', id, organizationId);
  }

  async findAnyDefinition(id: string): Promise<WorkflowDefinitionRecord | null> {
    return this.store.getAny<WorkflowDefinitionRecord>('workflow_definitions', id);
  }

  async patchDefinition(id: string, organizationId: string, patch: Partial<WorkflowDefinitionRecord>): Promise<WorkflowDefinitionRecord | null> {
    const updated = await this.store.patch('workflow_definitions', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findDefinition(id, organizationId) : null;
  }

  async listDefinitions(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<WorkflowDefinitionRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<WorkflowDefinitionRecord>('workflow_definitions', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: 'name',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async insertVersion(record: WorkflowVersionRecord): Promise<WorkflowVersionRecord> {
    await this.store.put('workflow_versions', record);
    await this.persistGraph(record);
    return record;
  }

  /** Persists graph nodes and edges as first-class rows for relational queries. */
  private async persistGraph(record: WorkflowVersionRecord): Promise<void> {
    for (const node of record.graph.nodes) {
      await this.store.put('workflow_nodes', {
        id: node.id,
        organizationId: record.organizationId,
        workflowVersionId: record.id,
        kind: node.kind,
        name: node.name,
        position: node.position,
        createdAt: record.createdAt,
        node,
      });
    }
    for (const edge of record.graph.edges) {
      await this.store.put('workflow_edges', {
        id: edge.id,
        organizationId: record.organizationId,
        workflowVersionId: record.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        type: edge.type,
        sourcePort: edge.sourcePort,
        targetPort: edge.targetPort,
        validation: edge.validation,
        createdAt: record.createdAt,
        edge,
      });
    }
  }

  async findVersion(id: string, organizationId: string): Promise<WorkflowVersionRecord | null> {
    return this.store.get<WorkflowVersionRecord>('workflow_versions', id, organizationId);
  }

  async findAnyVersion(id: string): Promise<WorkflowVersionRecord | null> {
    return this.store.getAny<WorkflowVersionRecord>('workflow_versions', id);
  }

  async patchVersion(id: string, organizationId: string, patch: Partial<WorkflowVersionRecord>): Promise<WorkflowVersionRecord | null> {
    const updated = await this.store.patch('workflow_versions', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findVersion(id, organizationId) : null;
  }

  async listVersions(workflowId: string, organizationId: string, request: PageRequest): Promise<PageResult<WorkflowVersionRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<WorkflowVersionRecord>('workflow_versions', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { workflowId },
      order: 'desc',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async graphNodes(organizationId: string, workflowVersionId: string): Promise<Array<WorkflowNode & Record<string, unknown>>> {
    const rows = await this.store.list<WorkflowNode & Record<string, unknown>>('workflow_nodes', {
      organizationId,
      filters: { workflowVersionId },
      limit: 2000,
    });
    return rows;
  }

  async graphEdges(organizationId: string, workflowVersionId: string): Promise<Array<WorkflowEdge & Record<string, unknown>>> {
    const rows = await this.store.list<WorkflowEdge & Record<string, unknown>>('workflow_edges', {
      organizationId,
      filters: { workflowVersionId },
      limit: 4000,
    });
    return rows;
  }
}

export type { WorkflowNode, WorkflowEdge };
