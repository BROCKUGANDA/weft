import { Inject, Injectable } from '@nestjs/common';
import type { ApprovalDecision, ApprovalRequest } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface ApprovalRequestRecord extends ApprovalRequest {
  id: string;
  organizationId: string;
}

@Injectable()
export class ApprovalsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insert(record: ApprovalRequestRecord): Promise<ApprovalRequestRecord> {
    await this.store.put('approvals', record);
    return record;
  }

  async find(id: string, organizationId: string): Promise<ApprovalRequestRecord | null> {
    return this.store.get<ApprovalRequestRecord>('approvals', id, organizationId);
  }

  async findAny(id: string): Promise<ApprovalRequestRecord | null> {
    return this.store.getAny<ApprovalRequestRecord>('approvals', id);
  }

  async patch(id: string, organizationId: string, patch: Partial<ApprovalRequestRecord>): Promise<ApprovalRequestRecord | null> {
    const updated = await this.store.patch('approvals', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.find(id, organizationId) : null;
  }

  async list(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<ApprovalRequestRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<ApprovalRequestRecord>('approvals', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      order: 'desc',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }
}

export type { ApprovalDecision };
