import { Injectable } from '@nestjs/common';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { WorkspacesRepository, type WorkspaceRecord } from './workspaces.repository';

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly repository: WorkspacesRepository,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, page: PageRequest): Promise<PageResult<WorkspaceRecord>> {
    return this.repository.list(organizationId, page);
  }

  async create(
    tenant: { organizationId: string; userId: string },
    input: { name: string; description?: string },
    correlationId?: string,
  ): Promise<WorkspaceRecord> {
    const now = new Date().toISOString();
    const workspace: WorkspaceRecord = {
      id: `wsp_${ulid()}`,
      organizationId: tenant.organizationId,
      name: input.name,
      description: input.description ?? '',
      createdBy: tenant.userId,
      createdAt: now,
      updatedAt: now,
      revision: 1,
    };
    const saved = await this.repository.insert(workspace);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'workspace.created',
      targetType: 'workspace',
      targetId: saved.id,
      outcome: 'success',
      metadata: { name: saved.name },
    }, correlationId);
    return saved;
  }

  async get(organizationId: string, workspaceId: string): Promise<WorkspaceRecord> {
    return this.requireWorkspace(organizationId, workspaceId);
  }

  async update(
    tenant: { organizationId: string; userId: string },
    workspaceId: string,
    patch: { name?: string; description?: string },
    baseRevision: number | undefined,
    correlationId?: string,
  ): Promise<WorkspaceRecord> {
    const workspace = await this.requireWorkspace(tenant.organizationId, workspaceId);
    if (baseRevision !== undefined && baseRevision !== workspace.revision) {
      throw WeftException.conflict(
        'Stale write: the workspace was modified by someone else',
        'WEFT-SYNC-001',
        { serverRevision: workspace.revision, clientRevision: baseRevision },
        'Refetch the workspace and reapply your change on top of the latest revision',
      );
    }
    const updated = await this.repository.patch(workspaceId, tenant.organizationId, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      revision: workspace.revision + 1,
      updatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw WeftException.notFound(`Workspace ${workspaceId} not found`);
    }
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'workspace.updated',
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'success',
      metadata: { revision: updated.revision },
    }, correlationId);
    return updated;
  }

  async remove(
    tenant: { organizationId: string; userId: string },
    workspaceId: string,
    correlationId?: string,
  ): Promise<void> {
    await this.requireWorkspace(tenant.organizationId, workspaceId);
    await this.repository.remove(workspaceId, tenant.organizationId);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'workspace.deleted',
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'success',
    }, correlationId);
  }

  async requireWorkspace(organizationId: string, workspaceId: string): Promise<WorkspaceRecord> {
    const anyWorkspace = await this.repository.findAny(workspaceId);
    // Cross-tenant and nonexistent workspaces are indistinguishable (404).
    if (!anyWorkspace || anyWorkspace.organizationId !== organizationId) {
      throw WeftException.notFound('Workspace not found');
    }
    return anyWorkspace;
  }
}
