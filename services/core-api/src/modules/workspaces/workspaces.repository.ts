import { Inject, Injectable } from '@nestjs/common';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface WorkspaceRecord {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Monotonic optimistic-concurrency revision. */
  revision: number;
}

@Injectable()
export class WorkspacesRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insert(record: WorkspaceRecord): Promise<WorkspaceRecord> {
    await this.store.put('workspaces', record);
    return record;
  }

  async find(id: string, organizationId: string): Promise<WorkspaceRecord | null> {
    return this.store.get<WorkspaceRecord>('workspaces', id, organizationId);
  }

  async findAny(id: string): Promise<WorkspaceRecord | null> {
    return this.store.getAny<WorkspaceRecord>('workspaces', id);
  }

  async patch(id: string, organizationId: string, patch: Partial<WorkspaceRecord>): Promise<WorkspaceRecord | null> {
    const updated = await this.store.patch('workspaces', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.find(id, organizationId) : null;
  }

  async remove(id: string, organizationId: string): Promise<boolean> {
    return this.store.remove('workspaces', id, organizationId);
  }

  async list(organizationId: string, request: PageRequest): Promise<PageResult<WorkspaceRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<WorkspaceRecord>('workspaces', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      search: request.search,
      searchField: 'name',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }
}
