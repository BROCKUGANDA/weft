# ADR 0005 — PostgreSQL with pgvector is the first knowledge layer

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `services/core-api`, `infrastructure/database`

---

## Context

WEFT needs two different kinds of storage.

**Transactional, tenant-scoped, relational** — organizations, workspaces,
missions, agents, workflow versions, runs, agent runs, tool runs, approvals,
audit events, usage records. This data is highly relational, needs
transactional integrity, needs a real query planner, and above all needs
**row-level isolation between tenants**. An audit trail that can be read
across tenants is not an audit trail.

**Vector retrieval** — context chunks, embeddings, semantic search over an
organization's documents. This data is high-volume, append-heavy, queried by
similarity, and has no transactional requirements of its own.

The options were:

| Option | Assessment |
| --- | --- |
| A dedicated vector database (Qdrant, Weaviate, Milvus, Pinecone) beside PostgreSQL | Excellent retrieval. But now the organization-scoped document set lives in two systems, and the tenant boundary has to be enforced in the vector store as well as the relational one. Two backups, two access-control surfaces. |
| A document store (MongoDB, DynamoDB) plus PostgreSQL plus a vector store | Three systems. Three consistency models. Rejected. |
| PostgreSQL only, without vectors | Simple, but no semantic retrieval; only keyword search. |
| **PostgreSQL with pgvector** | One system, one transaction boundary, one backup, one tenant wall. RLS works on the vector table exactly as it does on every other table. |

## Decision

**PostgreSQL 16 with the `pgvector` extension is the first knowledge layer.
All transactional state and all retrieval state live in it.**

### The consequences that decided it

**One tenant wall.** `PostgresStore.withClient` sets the session variable
`app.organization_id` on every connection before any statement runs:

```typescript
await client.query('SELECT set_config($1, $2, true)',
                   ['app.organization_id', organizationId]);
```

That single line makes PostgreSQL row-level security a **second** wall
beneath the application's. A repository bug that forgot to filter by
organization would still be caught by the database, because the session
variable would not match the row's tenant. This is why the ERD
([docs/database/erd.md](../../database/erd.md)) records a tenant column on
every tenant-owned table: it is the column the RLS policy reads.

**One backup, one restore, one point of failure.** An incident review that
needs the audit trail and the vectors needs one consistent snapshot.

**One transaction boundary.** A run record, its agent runs and its first
event are written atomically. There is no window where a run exists without
its first event, or where an event exists without its run.

**Retrieval is a query, not a service call.** `ContextRetriever` in the
agent runtime does BM25 over an organization-scoped corpus. The pgvector
extension is there for the semantic case, in the same database, under the
same RLS policy.

### What is stored where

| Data | Table | Retention |
| --- | --- | --- |
| Tenant-owned domain state | `organizations`, `workspaces`, `missions`, `agents`, `workflow_*`, `runs`, `approvals`, `audit_events` | Organization setting; audit is append-only and retention-exempt |
| Retrieval state | `context_sources`, `context_documents`, `context_chunks` | `retentionDays` on the source |
| Large bodies | Object storage (MinIO in the local stack), referenced by `payload_references.storageKey` | `retentionExpiresAt` on the reference |
| Ephemeral coordination | Redis — rate-limit windows, presence, cache | Bounded windows |

### The row-hybrid pattern

`services/core-api/src/repositories/schema-map.ts` documents the physical
model: listed fields are real scalar columns; everything else is serialized
into the table's `data` JSONB column.

```typescript
export const SCALAR_COLUMNS: Record<string, readonly string[]> = {
  workflow_runs: ['workspaceId', 'missionId', 'workflowVersionId', 'state',
                  'mode', 'startedAt', 'endedAt', 'durationMs', 'createdBy',
                  'correlationId', 'errorCode', 'errorMessage', 'errorNodeId'],
  ...
};
```

The hot query paths — tenant, state, run id, timestamps — are indexed
columns. The nested domain payloads — an agent's whole configuration, a
workflow's whole graph — stay atomic in JSONB, so a version is written and
read as one value and can never be half-updated.

This is the decision that lets the graph model be a first-class value rather
than a set of rows that must be reassembled.

## Consequences

### Positive

- One system to secure, back up, replicate and observe.
- The tenant boundary is enforced by the database, not only by the
  application.
- A transactional write and its vector write can be atomic when they need
  to be.
- No second datastore to learn, monitor and secure.

### Negative

- **Vector search at scale is PostgreSQL's job.** pgvector is not a
  specialised vector database. For the corpus sizes WEFT targets this is
  the right trade; at very large scale it would not be, and the migration
  path would be to a dedicated store.
- **A large JSONB column per row.** The hybrid pattern makes reads
  heavier than a normalized schema. The trade is deliberate: nested domain
  payloads are read whole, never joined field by field.
- **pgvector's index types have limits.** HNSW and IVFFlat each have their
  own memory and recall trade-offs.

### Neutral

The development stack runs `pgvector/pgvector:pg16` and the compose file
mounts a named volume for the data directory.

## Verification status

**The decision is implemented in the repository's persistence layer. The
database has never been started.**

- `services/core-api/src/repositories/postgres.store.ts` exists and was
  read in full: it sets `app.organization_id`, builds parameterised SQL,
  maps camelCase fields onto snake_case columns through
  `schema-map.ts`, and calls `assertAppendOnly` before every write to an
  append-only table.
- `services/core-api/src/repositories/store.ts` implements the same
  `TenantStore` interface against an in-memory map, so the repository layer
  can be exercised with no database.
- **No PostgreSQL instance was created.** No migration was applied and
  `infrastructure/database/seed.sql` was never executed.
- `services/core-api/migrations/` **does not exist** in this repository.
  `infrastructure/database/migrate.sh` is written to exit with a clear
  message when the directory is absent, and its README states: *"`migrate.sh`
  and `seed.sql` have **not been executed** in this environment: there is no
  PostgreSQL client/server or Docker runtime on the DevOps machine."*
- **The RLS policies themselves are not in this repository.** The
  `app.organization_id` session variable is set by the application, but the
  policies that would read it live in the absent migrations. The claim that
  the database is a second tenant wall is therefore a **design commitment
  whose enforcement is not in this repository.**
- The pgvector extension is referenced by the compose image choice, not by
  any code in this repository.

The schema described in [docs/database/erd.md](../../database/erd.md) is
derived from `schema-map.ts` and `packages/shared-types/src/index.ts`, not
from an applied migration. It is a specification of the intended physical
model.
