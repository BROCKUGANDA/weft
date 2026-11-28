# WEFT Entity Relationship Model

Every persisted entity, its columns, its relationships, its tenant scoping
and its retention.

**Sources.** `packages/shared-types/src/index.ts` (the domain shapes),
`services/core-api/src/repositories/schema-map.ts` (the physical column
mapping), `infrastructure/database/seed.sql` (the development seed).

> **The DDL is not in this repository.** `services/core-api/migrations/` does
> not exist. `infrastructure/database/migrate.sh` is written to exit with a
> clear message when the directory is absent. The model below is therefore a
> **specification derived from the code**, not a description of an applied
> schema. See §7.

---

## 1. The physical pattern

`schema-map.ts` documents how a record becomes a row:

> *Listed fields are real scalar columns; every other field of a record is
> serialized into the table's `data` JSONB column, which keeps nested domain
> payloads (agent configs, graphs, specs) atomic while hot query paths
> (id, tenant, state, run_id…) stay indexed SQL.*

Every tenant-owned table therefore has the shape:

```
id                 text primary key
organization_id    text not null          ← the tenant column
<scalar columns>                          ← listed in SCALAR_COLUMNS
data               jsonb not null default '{}'   ← everything else
created_at         timestamptz not null
```

The `data` column holds nested payloads: an agent's whole configuration, a
workflow's whole graph, a mission's whole specification. A version is written
and read as one value and can never be half-updated.

### The tenant column

**Every tenant-owned table carries `organization_id`.** It is not a
convention; it is the column the PostgreSQL row-level-security policy reads,
and the column `PostgresStore` filters on in every statement. A table
without it is a table that cannot be protected by the database.

Tables that are *not* tenant-owned — `users`, `sessions`, `roles`,
`permissions`, `idempotency_keys` — say so explicitly in §4.

---

## 2. Tenancy and identity

```
users ─────┬─< memberships >──── organizations ────< workspaces
            │                          │                    │
            └─< sessions              │                    │
                                       │                    │
                     organization_settings (1:1)             │
                     roles (per org) ──< permissions        │
                     organization_policies                     │
                                                               │
```

### users

The platform's human principals. Keyed by an external subject, not by a
platform id.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key |
| `email` | text | Scalar column |
| `displayName` | text | Scalar column |
| `externalSubject` | text | Scalar column; the OIDC `sub` |
| `lastLoginAt` | timestamptz | Scalar column |
| `data` | jsonb | Remaining fields |

Not tenant-owned: a user may belong to several organizations.

### memberships

The user's role in one organization.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `mem_`-prefixed |
| `organizationId` | text | Tenant column |
| `userId` | text | → `users` |
| `role` | text | Scalar column; one of `owner`, `admin`, `operator`, `reviewer`, `viewer` |
| `createdAt` | timestamptz | |

### sessions

Refresh tokens. **Not tenant-owned** — the session must be findable before
a tenant is known.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key |
| `userId` | text | Scalar column |
| `refreshTokenHash` | text | Scalar column. **The hash, never the token.** |
| `expiresAt` | timestamptz | Scalar column |
| `revokedAt` | timestamptz | Scalar column |
| `ip` | text | Scalar column |

### organizations

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `org_`-prefixed |
| `name` | text | Scalar column |
| `slug` | text | Scalar column; unique within the platform |
| `settings` | jsonb | `defaultExecutionLevel`, `defaultRunMode`, `retentionDays`, `requireApprovalForLevel`, `allowedProviders`, `emergencyStopActive` |
| `emergencyStopActive` | boolean | Scalar column; denormalised from `settings` for indexing |
| `createdAt` | timestamptz | |

### organization_settings

Key-value settings for the organization.

| Column | Type | Notes |
| --- | --- | --- |
| `organizationId` | text | Tenant column |
| `key` | text | Scalar column |
| `value` | jsonb | |

### roles and permissions

Fine-grained role definitions per organization, for permissions finer than
the five organization roles.

| roles | | permissions | |
| --- | --- | --- | --- |
| `organizationId` | text | `roleId` | text |
| `name` | text | `resource` | text |
| `rank` | int | `actions` | text[] |
| | | | |

### workspaces

The unit of organisation for missions, agents and workflows.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `wsp_`-prefixed |
| `organizationId` | text | Tenant column |
| `name` | text | Scalar column |
| `description` | text | Scalar column |
| `createdBy` | text | Scalar column |
| `revision` | int | Scalar column; the optimistic-concurrency counter |
| `createdAt` | timestamptz | |

---

## 3. Missions, agents and workflows

```
workspace ──< missions ──< mission_versions
                │
                └─< mission_plans          (the live planning progress)
                └─< mission_templates      (org-scoped library)

workspace ──< agents ──< agent_versions ──< agent_capabilities
workspace ──< workflow_definitions ──< workflow_versions ──┬─< workflow_nodes
                                                              ├─< workflow_edges
                                                              └─< workflow_policies
```

### missions

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `mis_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column → `workspaces` |
| `versionId` | text | Scalar column → `mission_versions` |
| `ownerId` | text | Scalar column |
| `state` | text | Scalar column |
| `version` | int | Scalar column |
| `revision` | int | Scalar column; optimistic concurrency |
| `createdBy` | text | Scalar column |
| `data` | jsonb | The `MissionSpec`: objective, desired outputs, constraints, sources, tools, budget, risk, approval, mode |

### mission_versions

Immutable revisions of a mission.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `misv_`-prefixed |
| `organizationId` | text | Tenant column |
| `missionId` | text | Scalar column → `missions` |
| `version` | int | Scalar column |
| `createdBy` | text | Scalar column |
| `data` | jsonb | The full spec at that version |

### mission_plans

The live planning progress. One row per mission in flight.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key |
| `organizationId` | text | Tenant column |
| `missionId` | text | Scalar column |
| `workspaceId` | text | Scalar column |
| `stage` | text | Scalar column; one of the seven `MISSION_PLAN_STAGES` |
| `stageIndex` | int | Scalar column; 0–6 |
| `data` | jsonb | `stageCount`, `message`, `updatedAt` |

### mission_templates

The reusable mission library.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `mtpl_`-prefixed |
| `organizationId` | text | Tenant column (nullable for global templates) |
| `name` | text | Scalar column |
| `category` | text | Scalar column |
| `version` | int | Scalar column |
| `published` | boolean | Scalar column |
| `createdBy` | text | Scalar column |
| `data` | jsonb | Objective seed, desired outputs, suggested constraints |

The development seed inserts **ten** templates.

### agents

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `agt_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column |
| `name` | text | Scalar column |
| `role` | text | Scalar column; one of the twelve `AGENT_ROLE_TEMPLATES` |
| `lifecycleState` | text | Scalar column; one of the eight `AGENT_LIFECYCLE_STATES` |
| `currentVersionId` | text | Scalar column → `agent_versions` |
| `createdBy` | text | Scalar column |
| `clonedFromAgentId` | text | Scalar column; provenance |
| `clonedFromVersionId` | text | Scalar column; provenance |
| `data` | jsonb | `tags`, `createdAt`, `updatedAt` |

### agent_versions

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `agv_`-prefixed |
| `organizationId` | text | Tenant column |
| `agentId` | text | Scalar column → `agents` |
| `version` | int | Scalar column |
| `status` | text | Scalar column; `draft`/`approved`/`published`/`deprecated` |
| `configHash` | text | Scalar column; the content hash |
| `createdBy` | text | Scalar column |
| `data` | jsonb | The complete `AgentConfig` |

### agent_capabilities

The flattened capability list for discovery and permission checking.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key |
| `organizationId` | text | Tenant column |
| `agentId` | text | Scalar column |
| `capability` | text | Scalar column |

### workflow_definitions

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `wfd_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column |
| `name` | text | Scalar column |
| `currentVersionId` | text | Scalar column → `workflow_versions` |
| `createdBy` | text | Scalar column |
| `revision` | int | Scalar column |
| `data` | jsonb | `description`, `createdAt`, `updatedAt` |

### workflow_versions

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `wfv_`-prefixed |
| `organizationId` | text | Tenant column |
| `workflowId` | text | Scalar column |
| `version` | int | Scalar column |
| `status` | text | Scalar column; `draft`/`published`/`deprecated` |
| `contentHash` | text | Scalar column; binds approvals to exact content |
| `createdBy` | text | Scalar column |
| `publishedAt` | timestamptz | Scalar column |
| `data` | jsonb | The notes, the created time, and the graph when the version is a draft |

### workflow_nodes and workflow_edges

The graph is stored as rows as well as in the version's `data`, so the
editor can query it without unpacking JSONB.

**workflow_nodes**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `wfn_`-prefixed |
| `organizationId` | text | Tenant column |
| `workflowVersionId` | text | Scalar column → `workflow_versions` |
| `kind` | text | Scalar column; one of the eighteen `WORKFLOW_NODE_KINDS` |
| `name` | text | Scalar column |
| `position` | jsonb | `{ x, y, z }` |
| `data` | jsonb | The kind-specific fields |

**workflow_edges**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `wfe_`-prefixed |
| `organizationId` | text | Tenant column |
| `workflowVersionId` | text | Scalar column |
| `sourceId` | text | Scalar column → `workflow_nodes` |
| `targetId` | text | Scalar column → `workflow_nodes` |
| `type` | text | Scalar column; one of the five `EDGE_TYPES` |
| `sourcePort` | text | Scalar column |
| `targetPort` | text | Scalar column |
| `validation` | text | Scalar column; `valid`/`invalid`/`unchecked` |
| `data` | jsonb | The transform, the required execution level, the schema name |

### workflow_policies

The policy attached to a specific workflow version.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key |
| `organizationId` | text | Tenant column |
| `workflowVersionId` | text | Scalar column |
| `data` | jsonb | The rules, the required roles, the budget ceilings |

---

## 4. Connectors and tools

```
connector_instances ──< connector_credentials_metadata
                │
                └──< tool_definitions ──< tool_versions
```

### connector_instances

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `cnx_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column |
| `provider` | text | Scalar column |
| `displayName` | text | Scalar column |
| `category` | text | Scalar column; one of the five `ConnectorCategory` values |
| `state` | text | Scalar column; one of the seven `ConnectorState` values |
| `data` | jsonb | `capabilities`, `rateLimit`, `createdAt`, `updatedAt` |

### connector_credentials_metadata

**Metadata only. The secret lives in the secret manager and never in this
table.**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key |
| `organizationId` | text | Tenant column |
| `connectorInstanceId` | text | Scalar column → `connector_instances` |
| `kind` | text | Scalar column; `oauth2`/`api_key`/`service_account`/`none` |
| `fingerprint` | text | Scalar column; a non-reversible label |
| `expiresAt` | timestamptz | Scalar column |
| `lastRotatedAt` | timestamptz | Scalar column |
| `data` | jsonb | `scopes` |

### tool_definitions

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `tool_`-prefixed |
| `organizationId` | text | Tenant column (nullable for built-in tools) |
| `workspaceId` | text | Scalar column |
| `name` | text | Scalar column |
| `provider` | text | Scalar column |
| `connectorId` | text | Scalar column → `connector_instances` |
| `data` | jsonb | The description, the required execution level, the risk |

### tool_versions

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `tlv_`-prefixed |
| `organizationId` | text | Tenant column |
| `toolDefinitionId` | text | Scalar column |
| `version` | text | Scalar column |
| `data` | jsonb | The input schema, the output schema, the timeout, the rate limit |

---

## 5. Execution

```
workflow_runs ──< agent_runs ──< tool_runs ──> payload_references
      │                                              ▲
      ├──< workflow_events                           │
      ├──< trace_records                             │
      ├──< approvals ──> approval decisions         │
      └──< usage_records                             │
```

### workflow_runs

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `run_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column |
| `missionId` | text | Scalar column → `missions` |
| `workflowVersionId` | text | Scalar column → `workflow_versions` |
| `state` | text | Scalar column; one of the twelve `RUN_STATES` |
| `mode` | text | Scalar column; `simulation`/`prepared`/`authorized` |
| `startedAt` | timestamptz | Scalar column |
| `endedAt` | timestamptz | Scalar column |
| `durationMs` | bigint | Scalar column |
| `createdBy` | text | Scalar column |
| `correlationId` | text | Scalar column |
| `errorCode` | text | Scalar column |
| `errorMessage` | text | Scalar column |
| `errorNodeId` | text | Scalar column |
| `data` | jsonb | `agentRunIds`, `approvalIds`, the cost summary |

### agent_runs

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `arun_`-prefixed |
| `organizationId` | text | Tenant column |
| `runId` | text | Scalar column → `workflow_runs` |
| `nodeId` | text | Scalar column → `workflow_nodes` |
| `agentId` | text | Scalar column → `agents` |
| `agentVersionId` | text | Scalar column → `agent_versions` |
| `state` | text | Scalar column |
| `startedAt` | timestamptz | Scalar column |
| `endedAt` | timestamptz | Scalar column |
| `costUsd` | numeric | Scalar column |
| `tokens` | int | Scalar column |

### tool_runs

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `trun_`-prefixed |
| `organizationId` | text | Tenant column |
| `runId` | text | Scalar column → `workflow_runs` |
| `nodeId` | text | Scalar column |
| `toolId` | text | Scalar column → `tool_definitions` |
| `toolVersionId` | text | Scalar column → `tool_versions` |
| `connectorId` | text | Scalar column |
| `state` | text | Scalar column |
| `startedAt` | timestamptz | Scalar column |
| `endedAt` | timestamptz | Scalar column |
| `durationMs` | bigint | Scalar column |
| `outputPayloadRef` | text | Scalar column → `payload_references` |
| `errorCode` | text | Scalar column |

### workflow_events

**Append-only.** The execution history (ADR 0009).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `evt_`-prefixed |
| `organizationId` | text | Tenant column |
| `runId` | text | Scalar column → `workflow_runs` |
| `seq` | int | Scalar column; **strictly increasing per run, no gaps** |
| `type` | text | Scalar column; one of the thirty-one `EVENT_TYPES` |
| `occurredAt` | timestamptz | Scalar column |
| `correlationId` | text | Scalar column |
| `workspaceId` | text | Scalar column |
| `workflowVersionId` | text | Scalar column |
| `nodeId` | text | Scalar column |
| `edgeId` | text | Scalar column |
| `agentRunId` | text | Scalar column |
| `toolRunId` | text | Scalar column |
| `payloadRef` | text | Scalar column → `payload_references` |
| `data` | jsonb | `meta`; the small, non-sensitive inline annotation |

The uniqueness constraint on `(organizationId, runId, seq)` is what enforces
"strictly increasing, no gaps, no duplicates" at the database level.

### trace_records

The summarised view of a run, for the trace list and export.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `trc_`-prefixed |
| `organizationId` | text | Tenant column |
| `runId` | text | Scalar column → `workflow_runs` |
| `workflowVersionId` | text | Scalar column |
| `startedAt` | timestamptz | Scalar column |
| `endedAt` | timestamptz | Scalar column |
| `status` | text | Scalar column |
| `eventCount` | int | Scalar column |
| `data` | jsonb | The event summaries, the cost summary, the error |

### payload_references

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `plr_`-prefixed |
| `organizationId` | text | Tenant column |
| `runId` | text | Scalar column |
| `storageKey` | text | Scalar column; the key in object storage |
| `contentType` | text | Scalar column |
| `byteSize` | bigint | Scalar column |
| `redacted` | boolean | Scalar column; **true means the body is the redacted form** |
| `sha256` | text | Scalar column; the content hash |
| `retentionExpiresAt` | timestamptz | Scalar column; **the retention control** |

### approvals

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `apr_`-prefixed |
| `organizationId` | text | Tenant column |
| `runId` | text | Scalar column → `workflow_runs` |
| `nodeId` | text | Scalar column |
| `toolId` | text | Scalar column |
| `fingerprint` | text | Scalar column; **the operation binding** |
| `requestedBy` | text | Scalar column; the requesting **agent** |
| `requestedAt` | timestamptz | Scalar column |
| `expiresAt` | timestamptz | Scalar column |
| `state` | text | Scalar column; `pending`/`approved`/`rejected`/`expired`/`cancelled` |
| `decidedBy` | text | Scalar column; the **human** approver |
| `decidedAt` | timestamptz | Scalar column |
| `policyVersion` | int | Scalar column |
| `requiredApprovals` | int | Scalar column |
| `data` | jsonb | `operation.summary`, `operation.arguments`, `decisionNote`, the approval decisions with their own fingerprints |

### usage_records

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `usg_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column |
| `runId` | text | Scalar column |
| `agentRunId` | text | Scalar column |
| `provider` | text | Scalar column |
| `model` | text | Scalar column |
| `promptTokens` | int | Scalar column |
| `completionTokens` | int | Scalar column |
| `totalTokens` | int | Scalar column |
| `costUsd` | numeric | Scalar column |
| `pricingConfigVersion` | text | Scalar column |
| `occurredAt` | timestamptz | Scalar column |

---

## 6. Context, memory, evaluation and collaboration

### context_sources, context_documents, context_chunks

| context_sources | context_documents | context_chunks |
| --- | --- | --- |
| `organizationId` | `organizationId` | `organizationId` |
| `workspaceId` | `sourceId` | `sourceId` |
| `name` | `title` | `documentId` |
| `kind` | `contentType` | `chunkIndex` |
| `state` | `byteSize` | `data` (the text) |
| `documentCount` | `checksum` | |
| `chunkCount` | `state` | |
| `retentionDays` | `chunkCount` | |
| | `qualityScore` | |
| | `data` (provenance) | |

`context_chunks` is the vector-bearing table: pgvector's embedding column
lives alongside the chunk text.

### memory_records

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `mem_`-prefixed |
| `organizationId` | text | Tenant column |
| `workspaceId` | text | Scalar column |
| `scope` | text | Scalar column; `mission`/`run`/`agent`/`organization`/`approved_reusable` |
| `ownerId` | text | Scalar column |
| `source` | text | Scalar column |
| `content` | text | Scalar column |
| `retentionDays` | int | Scalar column; **the retention control** |
| `accessScope` | text | Scalar column |
| `validationStatus` | text | Scalar column; `unvalidated`/`validated`/`rejected` |
| `deletionPolicy` | text | Scalar column; `manual`/`expiry`/`auto_on_run_delete` |

### evaluation_suites, evaluation_cases, evaluation_runs, evaluation_results

| evaluation_suites | evaluation_cases | evaluation_runs | evaluation_results |
| --- | --- | --- | --- |
| `organizationId` | `organizationId` | `organizationId` | `organizationId` |
| `workspaceId` | `suiteId` | `suiteId` | `runId` |
| `name` | `name` | `state` | `caseId` |
| | `scenario` | `startedAt` | `agentVersionId` |
| | `data` (input, assertions, fixtures) | `endedAt` | `passed` |
| | | `data` (candidates) | `latencyMs`, `tokens`, `costUsd`, `retries`, `failureReason`, `errorClass` |

`scenario` is one of the nine `ADVERSARIAL_SCENARIOS` or `standard`.

### collaboration_sessions, comments, annotations, sync_conflicts

| collaboration_sessions | comments | annotations | sync_conflicts |
| --- | --- | --- | --- |
| `organizationId` | `organizationId` | `organizationId` | `organizationId` |
| `workspaceId` | `sessionId` | `sessionId` | `sessionId` |
| `name` | `authorId` | `authorId` | `resourceType` |
| `createdBy` | `nodeId` / `edgeId` | `nodeId` | `resourceId` |
| `revision` | `body` | `position` | `clientRevision` |
| | `resolvedAt` | `body` | `serverRevision` |
| | | | `state`, `proposedBy`, `resolvedAt`, `resolution` |

### notifications

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `ntf_`-prefixed |
| `organizationId` | text | Tenant column |
| `userId` | text | Scalar column |
| `kind` | text | Scalar column; `approval`/`run`/`evaluation`/`policy`/`connector`/`comment`/`system` |
| `title` | text | Scalar column |
| `body` | text | Scalar column |
| `severity` | text | Scalar column; `info`/`warning`/`error` |
| `readAt` | timestamptz | Scalar column |
| `link` | text | Scalar column |

---

## 7. Audit and idempotency

### audit_events

**Append-only.** Enforced at the repository layer by
`assertAppendOnly` in `services/core-api/src/repositories/store.ts`, and
reflected in the database by an immutability trigger or rule.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `aud_`-prefixed |
| `organizationId` | text | Tenant column |
| `actorId` | text | Scalar column |
| `actorType` | text | Scalar column; `user`/`agent`/`system`/`policy` |
| `action` | text | Scalar column |
| `targetType` | text | Scalar column |
| `targetId` | text | Scalar column |
| `outcome` | text | Scalar column; `success`/`denied`/`failure` |
| `occurredAt` | timestamptz | Scalar column |
| `correlationId` | text | Scalar column |
| `data` | jsonb | The metadata, **redacted before it is written** |

`AuditService` has no mutation method. `AuditService.append` runs
`redactSecrets` over the metadata *before* the write; `export` applies the
same function again.

**Retention: none.** The audit trail is the one table for which retention
does not apply; it is deleted only by an explicit, deliberate act.

### idempotency_keys

**Not tenant-owned in the `organizationId` sense** — the record is keyed by
`organizationId + route + key` in its `id`, so the tenant is part of the
primary key rather than a nullable column.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | `idem_`-prefixed; base64url of `organizationId:route:key`, truncated to 26 chars |
| `organizationId` | text | Part of the key |
| `route` | text | Scalar column |
| `key` | text | Scalar column; the client's key |
| `responseStatus` | int | Scalar column |
| `data` | jsonb | The stored response, replayed verbatim |

**Retention: short.** The record exists only as long as a retry of the same
request is plausible. Once the window closes, the key may be reused for a
genuinely new request.

---

## 8. Retention summary

| Entity | Retention control | Where |
| --- | --- | --- |
| `organizations` | Organization setting `retentionDays` | `Organization.settings` |
| `audit_events` | **None** — append-only, retained indefinitely | — |
| `workflow_events` | Derived from the run's payload retention | — |
| `payload_references` | `retentionExpiresAt` | `PayloadReference.retentionExpiresAt` |
| `context_sources` | `retentionDays` | `ContextSource.retentionDays` |
| `context_documents` | Inherits the source's | — |
| `memory_records` | `retentionDays` + `deletionPolicy` | `MemoryRecord` |
| `idempotency_keys` | Short — the retry window | — |
| `sessions` | `expiresAt`, `revokedAt` | — |
| Everything else | Organization setting `retentionDays` | `Organization.settings` |

---

## 9. Indexes the access patterns require

| Index | Serves |
| --- | --- |
| `(organization_id, id)` on every tenant table | The list endpoint's tenant filter and cursor paging |
| `(organization_id, run_id, seq)` on `workflow_events` | The sequence guard and the replay fold |
| `unique (organization_id, run_id, seq)` on `workflow_events` | Strictly increasing sequences, no gaps, no duplicates |
| `(organization_id, state)` on `workflow_runs` | The run list filtered by state |
| `(organization_id, state)` on `connector_instances` | The connector list filtered by state |
| `(organization_id, node_id)` on `workflow_nodes` | The graph query for one version |
| `(organization_id, source_id)` on `workflow_edges` | The graph query for one version |
| `(organization_id, occurred_at desc)` on `audit_events` | The audit trail's reverse-chronological listing |
| `(organization_id, expires_at)` on `approvals` | The expiry sweep |
| `(organization_id, state)` on `approvals` | The pending-approval queue |
| `(organization_id, provider, model)` on `usage_records` | The usage aggregation |
| `ivfflat` or `hnsw` on the embedding column of `context_chunks` | Similarity retrieval |

The `organization_id` prefix on every composite index is deliberate: the
tenant filter is present in every query, so the index should lead with it.

---

## 10. Verification status

**The model is derived from code that exists. No database has ever been
created against it.**

**What was done.** Every table name, column name and column type in this
document was read from `services/core-api/src/repositories/schema-map.ts`
(the `SCALAR_COLUMNS` map, thirty-nine tables) and from the domain shapes in
`packages/shared-types/src/index.ts`. The tenant column, the `data` JSONB
column and the append-only rule were read from
`services/core-api/src/repositories/store.ts` and `postgres.store.ts`. The
ten development mission templates, the twelve agent role templates and the
fourteen-entry connector catalogue were read from
`infrastructure/database/seed.sql`.

**What was not done.**

- **The DDL does not exist in this repository.**
  `services/core-api/migrations/` is absent. `infrastructure/database/migrate.sh`
  is written to exit with a clear message when it is absent, and
  `infrastructure/database/README.md` states: *"`migrate.sh` and `seed.sql`
  have **not been executed** in this environment: there is no PostgreSQL
  client/server or Docker runtime on the DevOps machine."*
- **No table was created. No row was written. No query was issued.**
- **The row-level-security policies do not exist in this repository.** The
  application sets `app.organization_id`; the policies that would read it
  were expected to live in the absent migrations. The claim that the
  database is a second tenant wall is therefore **a design commitment whose
  enforcement is not present here.**
- **The indexes in §9 are a proposal.** They are derived from the access
  patterns in the contract, not from an applied schema.
- **The `unique (organization_id, run_id, seq)` constraint is a proposal.**
  `PostgresStore.nextSequence` computes the next value with
  `SELECT COALESCE(MAX(seq), 0) + 1`, which is **not safe against
  concurrent writers without that constraint or a lock**. This is recorded
  as an open item in the [QA manual](../testing/qa-manual.md).
- The column *types* are inferred from the domain shapes and the naming
  conventions of the schema map. They are not read from an applied DDL.
- The `data` JSONB round-trip in `PostgresStore.splitRow`/`toParams` was
  read, not exercised.

**Authoritative check.** Apply the migrations, then run
`infrastructure/database/seed.sql` and compare. See
[QA manual](../testing/qa-manual.md).
