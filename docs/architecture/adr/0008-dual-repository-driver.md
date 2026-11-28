# ADR 0008 — A dual repository driver: in-memory and PostgreSQL

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `services/core-api/src/repositories`

---

## Context

The Core API must run in three situations that have incompatible
requirements.

1. **A developer's laptop.** No database installed, no migration applied, no
   seed data. The API should start and every screen should work.
2. **CI.** Every pull request needs the full test suite to run in minutes,
   on a runner with no PostgreSQL service, with no risk of one test's
   transaction leaking into another's.
3. **A deployment.** Real persistence, real migrations, real concurrency,
   real row-level security.

The alternative to a dual driver is a single PostgreSQL dependency
everywhere. The cost is concrete: CI would need a service container or a
throwaway database, the first-run developer experience would require a
migration before anything worked, and every test would need a transaction
fixture and a teardown that could fail.

The risk of a dual driver is a different one: the two drivers could behave
differently, so a test could pass against the in-memory driver and fail in
production. The mitigation has to be that the two drivers implement the
**same narrow interface**, and that the interface is narrow enough that
behavioural drift is impossible in practice.

## Decision

**One `TenantStore` interface, two adapters, selected by `DATA_DRIVER`.**

### The interface

```typescript
export interface TenantStore {
  readonly driver: 'memory' | 'postgres';
  put<T extends { id: string }>(table: string, record: T): Promise<void>;
  get<T>(table: string, id: string, organizationId?: string): Promise<T | null>;
  getAny<T>(table: string, id: string): Promise<T | null>;
  list<T>(table: string, query: ListQuery): Promise<T[]>;
  patch(table: string, id: string, organizationId: string,
        patch: Record<string, unknown>): Promise<boolean>;
  remove(table: string, id: string, organizationId: string): Promise<boolean>;
  count(table: string, organizationId: string): Promise<number>;
  nextSequence(organizationId: string, runId: string): Promise<number>;
  health(): Promise<{ ok: boolean; driver: string; detail?: string }>;
  close(): Promise<void>;
}
```

### What the interface deliberately does not have

This is the important part. The interface has **no query language**. There
is no filter object, no join, no aggregation, no ordering expression beyond
`order: 'asc' | 'desc'`.

| Capability | How it is expressed |
| --- | --- |
| Tenant scoping | Every method takes `organizationId`, except `getAny` |
| Filtering | `filters: Record<string, string \| number \| boolean \| null>` — equality only, on scalar columns |
| Search | `search` + `searchField` — a case-insensitive substring on one field |
| Ordering | `order` — by id, ascending or descending |
| Paging | `afterId` — an exclusive lower bound on id |
| Limit | `limit` |

Because there is no query language, there is nothing for the two drivers to
implement differently. A method either exists in both or in neither.

### The two drivers

**`MemoryStore`** — a `Map` of tables, each a `Map` of records keyed by id.
Filters on `row.organizationId`, sorts by `id` with `localeCompare`,
paginates by slicing.

**`PostgresStore`** — a `pg` pool. Every query is parameterised. Filters
become `WHERE` clauses; a filter on a non-scalar column becomes
`data->>field = $n`. Search becomes `lower(...) LIKE $n`. Ordering becomes
`ORDER BY id ASC|DESC`. The tenant scope is `organization_id = $1` **and**
the session variable `app.organization_id` is set on the connection first.

### The selection

```typescript
export function resolveDriverName(): 'memory' | 'postgres' {
  return process.env.DATA_DRIVER === 'postgres' ? 'postgres' : 'memory';
}
```

The default is `memory`. The postgres driver is opt-in, which means the
failure mode of forgetting to configure it is a working in-memory API, not a
crash.

### The append-only guarantee

Both drivers enforce the same rule through the same function:

```typescript
export const APPEND_ONLY_TABLES: readonly string[] = ['audit_events'];

export function assertAppendOnly(table: string): void {
  if (APPEND_ONLY_TABLES.includes(table)) {
    throw new Error(`${table} is append-only: update and delete are forbidden`);
  }
}
```

`PostgresStore.patch` and `PostgresStore.remove` call it. The
`MemoryStore` does not need to, because `MemoryStore` has no update path
that the repository layer exposes for audit events — `BaseTenantRepository`
simply has no such method for them.

### The repository layer sits on top

`BaseTenantRepository` is where tenancy is applied, once, for both drivers:

```typescript
async require(id: string, organizationId: string): Promise<T> {
  const anyRow = await this.store.getAny<T>(this.table, id);
  if (!anyRow) throw WeftException.notFound(`${this.table} ${id} not found`);
  if (anyRow.organizationId !== organizationId) throw WeftException.crossTenant();
  return anyRow;
}
```

`require` distinguishes 404 from 403 — a distinction the two drivers
implement identically because it lives above them.

### The physical mapping

`schema-map.ts` maps camelCase record fields onto physical columns. Listed
fields are real columns; everything else is serialized into the table's
`data` JSONB column. This mapping is a property of the **postgres** driver,
which means the in-memory driver stores the record as-is and the postgres
driver splits it on the way in and rejoins it on the way out. The
reassembly is exact: `splitRow` copies the JSONB fields, then overlays the
scalar columns, then restores `id`, `organizationId` and `createdAt`.

## Consequences

### Positive

- A developer runs `npm run dev` and the API works. No database, no
  migration, no seed.
- CI needs no database service, so the suite is fast and deterministic.
- The interface is small enough that the two drivers cannot drift
  behaviourally in any way a module could detect.
- The postgres driver is exercised by the same repository code, so the
  tenant scoping is written once.
- The RLS session variable is set in exactly one place.

### Negative

- **The interface is deliberately limiting.** There is no join, no
  aggregation, no arbitrary filter. A new query need is a change to the
  interface, which means changing both drivers. This is the main tax.
- **The in-memory driver has no concurrency control.** Two concurrent writes
  to the same id race. The postgres driver has real transactions. A test
  that depends on concurrent write ordering will behave differently.
- **The in-memory driver does not enforce the physical constraints.** A
  column limit, a foreign key or a check constraint exists only in
  postgres, so a test can pass against the memory driver and fail on a real
  migration.
- **Data does not survive a restart** in memory mode. That is the point,
  but it means the memory driver cannot be used for anything persistent.

### Neutral

The `driver` field on the interface lets a module report which one it is
using. The `/platform/health` endpoint surfaces it.

## Verification status

**Both drivers are implemented. Neither was executed.**

- `services/core-api/src/repositories/store.ts` contains `TenantStore`,
  `MemoryStore`, `resolveDriverName`, `APPEND_ONLY_TABLES` and
  `assertAppendOnly`. It was read in full.
- `services/core-api/src/repositories/postgres.store.ts` contains
  `PostgresStore` with the parameterised SQL and the `app.organization_id`
  session variable. It was read in full.
- `services/core-api/src/repositories/schema-map.ts` contains
  `SCALAR_COLUMNS` for thirty-nine tables and the camelCase/snake_case
  mapping. It was read in full.
- `services/core-api/src/repositories/store.module.ts` provides the store
  through a `@Global()` module.
- **No test in this repository exercises either driver.**
  `services/core-api/package.json` declares `"test": "jest"` with
  `testRegex: "test/.*\\.spec\\.ts$"`, but **there is no `test/` directory
  in `services/core-api`**. The Core API therefore has no automated tests
  at all, and the claim that the two drivers behave identically is
  unverified.
- **No PostgreSQL instance was created.** No query was ever issued against
  one.
- The `data` JSONB round-trip in `splitRow`/`toParams` was read, not
  exercised.

This is the largest test gap in the repository and is recorded as an open
item in the [QA manual](../../testing/qa-manual.md).
