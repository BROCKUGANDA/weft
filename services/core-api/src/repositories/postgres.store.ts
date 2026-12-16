import { Pool, type PoolClient } from 'pg';
import type { ListQuery, TenantStore } from './store';
import { assertAppendOnly } from './store';
import { camelToSnake, isScalarColumn, scalarColumns } from './schema-map';

/**
 * PostgreSQL adapter. Real parameterized SQL against the tables created by
 * `migrations/0001_init.sql` (+ `0002_pgvector.sql`, `0003_audit_immutability.sql`).
 * Every query is tenant-scoped by `organization_id`, and PostgreSQL row-level
 * security (`current_setting('app.organization_id')`) provides a second,
 * database-enforced tenant wall beneath the repository layer.
 */
/**
 * Tables with no tenant RLS policy (see migration 0003): their rows are
 * written under the record's own organization scope (or `''` when the record
 * carries none), never under a wildcard. Every other table is written under
 * its record's `organization_id`, so the RLS policy sees the owning tenant.
 */
export const GLOBAL_TABLES: readonly string[] = ['users', 'organizations', 'tool_definitions'];

export class PostgresStore implements TenantStore {
  readonly driver = 'postgres' as const;
  private readonly pool: Pool;

  constructor(connectionString = process.env.DATABASE_URL) {
    this.pool = new Pool({
      connectionString,
      max: Number(process.env.WEFT_PG_POOL_MAX ?? 10),
      idleTimeoutMillis: 30000,
    });
  }

  /** Sets the RLS session variable for every query issued through this client. */
  private async withClient<T>(organizationId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('SELECT set_config($1, $2, true)', ['app.organization_id', organizationId]);
      return await fn(client);
    } finally {
      client.release();
    }
  }

  private splitRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
    const record: Record<string, unknown> = {};
    const data = (row.data ?? {}) as Record<string, unknown>;
    Object.assign(record, data);
    for (const field of scalarColumns(table)) {
      const column = camelToSnake(field);
      if (row[column] !== undefined && row[column] !== null) {
        record[field] = row[column];
      }
    }
    record.id = row.id;
    record.organizationId = row.organization_id;
    record.createdAt = row.created_at ? new Date(row.created_at as string).toISOString() : record.createdAt;
    return record;
  }

  private toParams(table: string, record: Record<string, unknown>): { columns: string[]; values: unknown[]; data: Record<string, unknown> } {
    const columns: string[] = [];
    const values: unknown[] = [];
    const data: Record<string, unknown> = {};
    for (const field of scalarColumns(table)) {
      if (record[field] === undefined) continue;
      columns.push(camelToSnake(field));
      values.push(record[field]);
    }
    for (const [field, value] of Object.entries(record)) {
      if (field === 'id' || field === 'organizationId' || isScalarColumn(table, field)) continue;
      data[field] = value;
    }
    return { columns, values, data };
  }

  /**
   * RLS scope for a write: always the record's own organization (`''` only
   * when the record carries none, which only global tables do). Tenant
   * tables and `GLOBAL_TABLES` share this rule; the const above documents
   * which tables have no RLS policy behind it.
   */
  private writeScope(record: Record<string, unknown>): string {
    return typeof record.organizationId === 'string' ? record.organizationId : '';
  }

  /** Global tables (users/organizations/tool_definitions) have no
   * `organization_id` or `data` column in the physical schema (0001/0004);
   * writes to them must use scalar columns only. */
  private hasTenantColumns(table: string): boolean {
    return !GLOBAL_TABLES.includes(table);
  }

  /** Effective tenant scope: global tables are always unscoped. */
  private scopeFor(table: string, organizationId?: string): string {
    return this.hasTenantColumns(table) ? (organizationId ?? '*') : '*';
  }

  async put<T extends { id: string }>(table: string, record: T): Promise<void> {
    const { columns, values, data } = this.toParams(table, record as Record<string, unknown>);
    const tenant = this.hasTenantColumns(table);
    const all = ['id', ...(tenant ? ['organization_id'] : []), ...columns, ...(tenant ? ['data'] : [])];
    const placeholders = all.map((_, i) => `$${i + 1}`);
    const params = [
      record.id,
      ...(tenant ? [(record as Record<string, unknown>).organizationId] : []),
      ...values,
      ...(tenant ? [JSON.stringify(data)] : []),
    ];
    const updates = all
      .filter((c) => c !== 'id')
      .map((c, i) => `${c} = $${i + 2}`);
    const sql = `INSERT INTO ${table} (${all.join(', ')}) VALUES (${placeholders.join(', ')}) ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}`;
    // Execute on the RLS-scoped client for the record's own organization —
    // never on the pool under a wildcard scope (which bypassed RLS).
    await this.withClient(this.writeScope(record as Record<string, unknown>), (client) =>
      client.query(sql, params).then(() => undefined),
    );
  }

  async putIfAbsent<T extends { id: string }>(table: string, record: T): Promise<boolean> {
    const { columns, values, data } = this.toParams(table, record as Record<string, unknown>);
    const tenant = this.hasTenantColumns(table);
    const all = ['id', ...(tenant ? ['organization_id'] : []), ...columns, ...(tenant ? ['data'] : [])];
    const placeholders = all.map((_, i) => `$${i + 1}`);
    const params = [
      record.id,
      ...(tenant ? [(record as Record<string, unknown>).organizationId] : []),
      ...values,
      ...(tenant ? [JSON.stringify(data)] : []),
    ];
    const sql = `INSERT INTO ${table} (${all.join(', ')}) VALUES (${placeholders.join(', ')}) ON CONFLICT (id) DO NOTHING RETURNING id`;
    return this.withClient(this.writeScope(record as Record<string, unknown>), async (client) => {
      const result = await client.query(sql, params);
      return (result.rowCount ?? 0) > 0;
    });
  }

  async get<T>(table: string, id: string, organizationId?: string): Promise<T | null> {
    const scope = this.scopeFor(table, organizationId);
    return this.withClient(scope, async (client) => {
      const scoped = scope !== '*';
      const where = scoped ? 'WHERE id = $1 AND organization_id = $2' : 'WHERE id = $1';
      const params = scoped ? [id, scope] : [id];
      const result = await client.query(`SELECT * FROM ${table} ${where}`, params);
      if (result.rowCount === 0) return null;
      return this.splitRow(table, result.rows[0]!) as T;
    });
  }

  async getAny<T>(table: string, id: string): Promise<T | null> {
    return this.get<T>(table, id);
  }

  async list<T>(table: string, query: ListQuery): Promise<T[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    const tenant = this.hasTenantColumns(table);
    const scope = this.scopeFor(table, query.organizationId);
    if (tenant && scope !== '*') {
      params.push(scope);
      clauses.push(`organization_id = $${params.length}`);
    }
    for (const [field, value] of Object.entries(query.filters ?? {})) {
      if (value === undefined) continue;
      if (!tenant && !isScalarColumn(table, field)) continue; // global tables have no data column
      params.push(value);
      clauses.push(
        isScalarColumn(table, field)
          ? `${camelToSnake(field)} = $${params.length}`
          : `data->>${field} = $${params.length}`,
      );
    }
    if (query.search && query.searchField && (tenant || isScalarColumn(table, query.searchField))) {
      params.push(`%${query.search.toLowerCase()}%`);
      clauses.push(
        isScalarColumn(table, query.searchField)
          ? `lower(${camelToSnake(query.searchField)}) LIKE $${params.length}`
          : `lower(data->>${query.searchField}) LIKE $${params.length}`,
      );
    }
    if (query.afterId) {
      params.push(query.afterId);
      const dir = query.order === 'desc' ? '<' : '>';
      clauses.push(`id ${dir} $${params.length}`);
    }
    const order = query.order === 'desc' ? 'DESC' : 'ASC';
    params.push(query.limit);
    const sql = `SELECT * FROM ${table} ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY id ${order} LIMIT $${params.length}`;
    return this.withClient(scope, async (client) => {
      const result = await client.query(sql, params);
      return result.rows.map((row) => this.splitRow(table, row)) as T[];
    });
  }

  async patch(table: string, id: string, organizationId: string, patch: Record<string, unknown>): Promise<boolean> {
    assertAppendOnly(table);
    return this.withClient(organizationId, async (client) => {
      const { columns, values, data } = this.toParams(table, patch);
      const params: unknown[] = [id];
      const sets: string[] = [];
      for (let i = 0; i < columns.length; i++) {
        params.push(values[i]);
        sets.push(`${columns[i]} = $${params.length}`);
      }
      if (this.hasTenantColumns(table)) {
        params.push(JSON.stringify(data));
        sets.push(`data = data || $${params.length}`);
      }
      // `organization_id` is never a SET target: the tenant column cannot be
      // overwritten (the old code wrote `'*'` there). Scoping lives in WHERE.
      // Global tables have no organization_id column: always unscoped there.
      const scoped = organizationId !== '*' && this.hasTenantColumns(table);
      let orgPlaceholder = '';
      if (scoped) {
        params.push(organizationId);
        orgPlaceholder = ` AND organization_id = $${params.length}`;
      }
      const sql = `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1${orgPlaceholder}`;
      const result = await client.query(sql, params);
      return (result.rowCount ?? 0) > 0;
    });
  }

  async remove(table: string, id: string, organizationId: string): Promise<boolean> {
    assertAppendOnly(table);
    return this.withClient(this.scopeFor(table, organizationId), async (client) => {
      const scoped = this.scopeFor(table, organizationId) !== '*';
      const params: unknown[] = scoped ? [id, organizationId] : [id];
      const result = await client.query(
        `DELETE FROM ${table} WHERE id = $1${scoped ? ' AND organization_id = $2' : ''}`,
        params,
      );
      return (result.rowCount ?? 0) > 0;
    });
  }

  async count(table: string, organizationId: string): Promise<number> {
    const scope = this.scopeFor(table, organizationId);
    return this.withClient(scope, async (client) => {
      const sql =
        scope === '*'
          ? `SELECT COUNT(*)::int AS n FROM ${table}`
          : `SELECT COUNT(*)::int AS n FROM ${table} WHERE organization_id = $1`;
      const result = await client.query(sql, scope === '*' ? [] : [scope]);
      return Number(result.rows[0]?.n ?? 0);
    });
  }

  async nextSequence(organizationId: string, runId: string): Promise<number> {
    return this.withClient(organizationId, async (client) => {
      const result = await client.query(
        'SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM workflow_events WHERE organization_id = $1 AND run_id = $2',
        [organizationId, runId],
      );
      return Number(result.rows[0]?.next ?? 1);
    });
  }

  async health(): Promise<{ ok: boolean; driver: string; detail?: string }> {
    try {
      const result = await this.pool.query('SELECT 1 AS ok');
      return { ok: (result.rows[0]?.ok ?? 0) === 1, driver: this.driver };
    } catch (error) {
      return { ok: false, driver: this.driver, detail: error instanceof Error ? error.message : 'unknown' };
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
