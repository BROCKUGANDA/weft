/**
 * Repository abstraction. Two adapters exist:
 *  - `memory` (default): fully functional, so the API boots and tests run with
 *    no database.
 *  - `postgres`: real SQL over `pg` against the migrations in `migrations/`.
 *
 * Domain repositories (one per module) sit on top of this interface and are the
 * ONLY place tenant scoping is applied — `organizationId` is part of every
 * query, so cross-tenant access is impossible below the controller layer.
 */

export interface ListQuery {
  organizationId: string;
  /** Exclusive lower bound on `id` (cursor pagination). */
  afterId?: string;
  limit: number;
  /** Equality filters on scalar columns (camelCase field names). */
  filters?: Record<string, string | number | boolean | null | undefined>;
  /** Substring search, lowercased, on `searchField`. */
  search?: string;
  searchField?: string;
  /** Ascending (default) or descending id order. */
  order?: 'asc' | 'desc';
}

export interface TenantStore {
  readonly driver: 'memory' | 'postgres';
  /** Insert or replace a full record. */
  put<T extends { id: string }>(table: string, record: T): Promise<void>;
  /**
   * Atomic insert-if-absent by id: resolves `true` when the record was
   * inserted (the caller won the claim), `false` when the id already existed
   * (no overwrite). Used for idempotency claims.
   */
  putIfAbsent<T extends { id: string }>(table: string, record: T): Promise<boolean>;
  /** Read by id, optionally tenant-scoped. */
  get<T>(table: string, id: string, organizationId?: string): Promise<T | null>;
  /** Read by id ignoring tenant (used to distinguish 404 from 403 cross-tenant). */
  getAny<T>(table: string, id: string): Promise<T | null>;
  list<T>(table: string, query: ListQuery): Promise<T[]>;
  /** Partial update; returns false when the row does not exist for the tenant. */
  patch(table: string, id: string, organizationId: string, patch: Record<string, unknown>): Promise<boolean>;
  remove(table: string, id: string, organizationId: string): Promise<boolean>;
  count(table: string, organizationId: string): Promise<number>;
  /** Next monotonic event sequence for a run (`workflow_events.seq`). */
  nextSequence(organizationId: string, runId: string): Promise<number>;
  health(): Promise<{ ok: boolean; driver: string; detail?: string }>;
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// In-memory driver
// ---------------------------------------------------------------------------

export class MemoryStore implements TenantStore {
  readonly driver = 'memory' as const;
  private readonly tables = new Map<string, Map<string, Record<string, unknown>>>();
  private readonly sequences = new Map<string, number>();

  private table(name: string): Map<string, Record<string, unknown>> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  async put<T extends { id: string }>(table: string, record: T): Promise<void> {
    this.table(table).set(record.id, structuredClone(record) as Record<string, unknown>);
  }

  async putIfAbsent<T extends { id: string }>(table: string, record: T): Promise<boolean> {
    // Synchronous check-and-set: no await between the check and the set, so
    // concurrent callers on this event loop cannot both win the claim.
    const tableRef = this.table(table);
    if (tableRef.has(record.id)) return false;
    tableRef.set(record.id, structuredClone(record) as Record<string, unknown>);
    return true;
  }

  async get<T>(table: string, id: string, organizationId?: string): Promise<T | null> {
    const row = this.table(table).get(id);
    if (!row) return null;
    if (organizationId !== undefined && organizationId !== '*' && row.organizationId !== organizationId) {
      return null;
    }
    return structuredClone(row) as T;
  }

  async getAny<T>(table: string, id: string): Promise<T | null> {
    const row = this.table(table).get(id);
    return row ? (structuredClone(row) as T) : null;
  }

  async list<T>(table: string, query: ListQuery): Promise<T[]> {
    const { organizationId, afterId, limit, filters, search, searchField, order } = query;
    const tenantScope = organizationId === '*' ? () => true : (row: Record<string, unknown>) => row.organizationId === organizationId;
    const rows = [...this.table(table).values()]
      .filter(tenantScope)
      .filter((row) => {
        if (!filters) return true;
        return Object.entries(filters).every(([key, value]) => {
          if (value === undefined) return true;
          return row[key] === value;
        });
      })
      .filter((row) => {
        if (!search || !searchField) return true;
        const target = row[searchField];
        return typeof target === 'string' && target.toLowerCase().includes(search.toLowerCase());
      })
      .sort((a, b) => {
        const aId = String((a as { id?: unknown }).id ?? '');
        const bId = String((b as { id?: unknown }).id ?? '');
        return order === 'desc' ? bId.localeCompare(aId) : aId.localeCompare(bId);
      });

    const startIdx = afterId ? rows.findIndex((r) => r.id === afterId) + 1 : 0;
    return rows.slice(Math.max(startIdx, 0), Math.max(startIdx, 0) + limit) as T[];
  }

  async patch(
    table: string,
    id: string,
    organizationId: string,
    patch: Record<string, unknown>,
  ): Promise<boolean> {
    assertAppendOnly(table);
    const row = this.table(table).get(id);
    if (!row) return false;
    if (organizationId !== '*' && row.organizationId !== organizationId) return false;
    Object.assign(row, structuredClone(patch) as Record<string, unknown>);
    return true;
  }

  async remove(table: string, id: string, organizationId: string): Promise<boolean> {
    assertAppendOnly(table);
    const row = this.table(table).get(id);
    if (!row) return false;
    if (organizationId !== '*' && row.organizationId !== organizationId) return false;
    this.table(table).delete(id);
    return true;
  }

  async count(table: string, organizationId: string): Promise<number> {
    const tenantScope = organizationId === '*' ? () => true : (row: Record<string, unknown>) => row.organizationId === organizationId;
    let n = 0;
    for (const row of this.table(table).values()) {
      if (tenantScope(row)) n++;
    }
    return n;
  }

  async nextSequence(organizationId: string, runId: string): Promise<number> {
    const key = `${organizationId}:${runId}`;
    const next = (this.sequences.get(key) ?? 0) + 1;
    this.sequences.set(key, next);
    return next;
  }

  async health(): Promise<{ ok: boolean; driver: string }> {
    return { ok: true, driver: this.driver };
  }

  async close(): Promise<void> {
    this.tables.clear();
    this.sequences.clear();
  }
}

/** Creates the store selected by `DATA_DRIVER` (`postgres` | `memory`, default memory). */
export function resolveDriverName(): 'memory' | 'postgres' {
  return process.env.DATA_DRIVER === 'postgres' ? 'postgres' : 'memory';
}

/** Tables that must never be mutated or deleted from (audit immutability). */
export const APPEND_ONLY_TABLES: readonly string[] = ['audit_events'];

export function assertAppendOnly(table: string): void {
  if (APPEND_ONLY_TABLES.includes(table)) {
    throw new Error(`${table} is append-only: update and delete are forbidden`);
  }
}
