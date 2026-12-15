import { decodeCursor, encodeCursor, type PageRequest, type PageResult } from '../common/pagination';
import { WeftException } from '../common/weft-error';
import type { ListQuery, TenantStore } from './store';

/**
 * Base class for every tenant-scoped repository.
 *
 * All access funnels through `organizationId`-filtered store calls, and
 * `require()` makes cross-tenant hits indistinguishable from missing rows
 * (identical 404 `WEFT-DATA-002`) — tenant isolation lives here, not in
 * the controllers.
 */
export abstract class BaseTenantRepository<T extends { id: string; organizationId: string }> {
  protected constructor(
    protected readonly store: TenantStore,
    readonly table: string,
  ) {}

  async insert(record: T): Promise<T> {
    await this.store.put(this.table, record);
    return record;
  }

  async find(id: string, organizationId: string): Promise<T | null> {
    return this.store.get<T>(this.table, id, organizationId);
  }

  /** Same as `find` but without tenant scope — used only to tell 404 from 403. */
  async findAny(id: string): Promise<T | null> {
    return this.store.getAny<T>(this.table, id);
  }

  /**
   * Fetch or throw. Nonexistent and cross-tenant rows are indistinguishable:
   * both yield the identical 404 `WEFT-DATA-002` envelope, so tenant
   * membership of an id cannot be enumerated. (The correlation id assigned
   * by middleware is the only permitted difference between the two cases.)
   */
  async require(id: string, organizationId: string): Promise<T> {
    const anyRow = await this.store.getAny<T>(this.table, id);
    if (!anyRow || anyRow.organizationId !== organizationId) {
      throw WeftException.notFound(`${this.table} not found`);
    }
    return anyRow;
  }

  async patch(id: string, organizationId: string, patch: Partial<T>): Promise<T | null> {
    const updated = await this.store.patch(this.table, id, organizationId, patch as Record<string, unknown>);
    if (!updated) {
      const anyRow = await this.store.getAny<T>(this.table, id);
      if (!anyRow) throw WeftException.notFound(`${this.table} ${id} not found`);
      throw WeftException.crossTenant();
    }
    return this.find(id, organizationId);
  }

  async remove(id: string, organizationId: string): Promise<boolean> {
    return this.store.remove(this.table, id, organizationId);
  }

  async count(organizationId: string): Promise<number> {
    return this.store.count(this.table, organizationId);
  }

  async page(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<T>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<T>(this.table, {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: request.searchField,
      order: request.order,
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return {
      items,
      hasMore,
      ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}),
    };
  }

  /** Direct filtered list (no cursor) for internal joins. */
  async listAll(organizationId: string, filters?: ListQuery['filters'], limit = 500): Promise<T[]> {
    return this.store.list<T>(this.table, { organizationId, filters, limit });
  }
}
