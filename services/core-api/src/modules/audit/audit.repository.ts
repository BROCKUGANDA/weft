import { Injectable } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { type ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface AuditEventRecord {
  id: string;
  organizationId: string;
  actorId: string;
  actorType: 'user' | 'agent' | 'system' | 'policy';
  action: string;
  targetType: string;
  targetId: string;
  outcome: 'success' | 'denied' | 'failure';
  occurredAt: string;
  correlationId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Audit repository — deliberately append-only. There is no update or delete
 * method; the memory store and the PostgreSQL adapter both reject mutations
 * (`APPEND_ONLY_TABLES` + the `0003_audit_immutability.sql` trigger).
 */
@Injectable()
export class AuditRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async append(event: AuditEventRecord): Promise<AuditEventRecord> {
    await this.store.put('audit_events', event);
    return event;
  }

  async find(id: string, organizationId: string): Promise<AuditEventRecord | null> {
    return this.store.get<AuditEventRecord>('audit_events', id, organizationId);
  }

  async list(
    organizationId: string,
    request: PageRequest & { filters?: ListQuery['filters'] },
  ): Promise<PageResult<AuditEventRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<AuditEventRecord>('audit_events', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: 'action',
      order: request.order,
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async exportAll(organizationId: string, limit = 10000): Promise<AuditEventRecord[]> {
    return this.store.list<AuditEventRecord>('audit_events', { organizationId, limit });
  }
}
