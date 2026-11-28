# WEFT Functional Specification

Module-by-module behaviour for the fifteen product modules.

**Vocabulary authority:** `packages/shared-types/src/`,
`packages/api-contracts/src/index.ts`, `packages/validation-schemas/src/index.ts`,
`packages/event-protocol/src/index.ts`, `packages/design-tokens/src/tokens.json`.

This document describes what the code does. Where a module's implementation is
partial, that is stated plainly rather than filled in with an intention.

---

## Module map

| # | Module | Primary surface | Primary implementation |
| --- | --- | --- | --- |
| 1 | Tenancy and identity | Studio sign-in, org switcher | `services/core-api/src/common/auth.guard.ts`, `tenant.guard.ts`, `modules/auth/oidc.client.ts` |
| 2 | Mission Desk | Studio `/missions`, THE LOOM | `packages/validation-schemas/src/index.ts`, `services/agent-runtime/src/agent_runtime/planning/` |
| 3 | Agent Registry | Studio `/agents`, THE FOUNDRY | `packages/shared-types/src/agents.ts`, `packages/validation-schemas/src/index.ts` |
| 4 | Workflow Graph | Studio `/workflows`, THE LOOM | `packages/shared-types/src/workflow.ts`, `apps/weft-studio/src/components/graph/` |
| 5 | Connectors and tools | Studio `/connectors` | `services/core-api/src/repositories/schema-map.ts`, `services/agent-runtime/src/agent_runtime/tools/` |
| 6 | Context and memory | Studio `/context` | `services/agent-runtime/src/agent_runtime/context/`, `packages/shared-types/src/index.ts` |
| 7 | Execution and run control | Studio `/runs`, THE THEATRE | `services/agent-runtime/src/agent_runtime/execution/` |
| 8 | Governance and policy | Studio `/guard`, WEFT GUARD | `services/agent-runtime/src/agent_runtime/security/policy.py`, `config/policies/default.yaml` |
| 9 | Approvals | Studio `/approvals`, THE THEATRE queue | `packages/shared-types/src/index.ts`, `packages/validation-schemas/src/index.ts` |
| 10 | Traces and replay | Studio `/traces`, THE REPLAY CHAMBER | `packages/shared-types/src/index.ts`, `apps/weft-spatial/Assets/Scripts/Core/AppState.cs` |
| 11 | Evaluation | Studio `/evaluations`, THE ARENA | `services/agent-runtime/src/agent_runtime/evaluation/` |
| 12 | Usage and cost | Studio `/usage` | `services/agent-runtime/src/agent_runtime/providers/registry.py`, `packages/shared-types/src/index.ts` |
| 13 | Collaboration | Studio `/collaboration` | `packages/shared-types/src/index.ts`, `apps/weft-studio/src/lib/sync/` |
| 14 | Audit | Studio audit views | `services/core-api/src/modules/audit/` |
| 15 | Design system and spatial client | Both clients | `packages/design-tokens/`, `packages/glyph-assets/`, `apps/weft-spatial/` |

---

## 1. Tenancy and identity

### 1.1 What it does

Resolves who the caller is, which organization they are acting for, and what
they are permitted to do. This module is the only place tenancy is decided;
everything downstream inherits the decision.

### 1.2 Authentication

`AuthGuard` (`services/core-api/src/common/auth.guard.ts`) runs before every
protected route.

1. A route marked `@Public()` is allowed through untouched.
2. Otherwise the `Authorization` header must be present and start with
   `bearer ` (case-insensitive). If it is missing, `WeftException.unauthorized()`
   is thrown: code `WEFT-AUTH-001`, HTTP 401, severity `error`,
   `retryable: false`, recovery hint
   *"Provide a valid Authorization: Bearer <access token> header"*.
3. The token is verified by `TokenService.verifyAccessToken`.
   - A signature or issuer failure yields `WEFT-AUTH-002` (`invalidToken`),
     HTTP 401, recovery hint *"Sign in again through /auth/sessions"*.
   - A valid signature with an expired token yields `WEFT-AUTH-003`
     (`expiredToken`), HTTP 401, `retryable: true`, recovery hint
     *"Refresh the session through /auth/sessions/refresh"*. This is the only
     authentication failure marked retryable, because it is the only one the
     client can fix without a new sign-in.
4. On success the principal is attached to the request under the key
   `weft.auth` as `{ userId, sessionId, email, displayName }` and read back
   with `authOf(request)`.

### 1.3 Token issuance

`TokenService` (`services/core-api/src/common/token.service.ts`) signs a
short-lived access token with `jose`:

- Algorithm `HS256`; secret from `WEFT_JWT_SECRET`.
- Default TTL 900 seconds, overridable with `WEFT_ACCESS_TOKEN_TTL_SECONDS`.
- Claims: `sub` = user id, `jti` = session id, `email`, `displayName`;
  issuer `weft-core-api`.
- `TokenService.assertConfigured()` throws when `DATA_DRIVER=postgres` and no
  secret is set, so a production deployment cannot silently start on the
  development default `'weft-development-secret-do-not-use-in-production'`.

The `sessions` table stores only `refreshTokenHash`, never the token itself.

### 1.4 Identity providers

`modules/auth/oidc.client.ts` defines the `OidcClient` interface with two
implementations, selected by `createOidcClient()`:

| Condition | Implementation | Behaviour |
| --- | --- | --- |
| `WEFT_OIDC_ISSUER` unset | `DevOidcClient` | Deterministic subject `dev-<sha256(email)[0:24]>`. Requires an email containing `@`. Never used in production. |
| `WEFT_OIDC_ISSUER` set | `JoseOidcClient` | Authorization-code flow. Discovers `token_endpoint`, `jwks_uri` and `issuer` from `/.well-known/openid-configuration`; verifies the `id_token` against the remote JWKS with issuer and audience checks. |

Configuration: `WEFT_OIDC_ISSUER`, `WEFT_OIDC_CLIENT_ID`,
`WEFT_OIDC_CLIENT_SECRET`.

### 1.5 Tenant resolution

`TenantGuard` (`services/core-api/src/common/tenant.guard.ts`) resolves the
organization in a fixed order:

1. `:orgId` route parameter.
2. `workspaceId` in the request body — the workspace is loaded and its
   `organizationId` is used. A missing workspace is `WEFT-DATA-002` (404).
3. `:workspaceId` route parameter — same resolution.
4. The `x-organization-id` header.
5. The caller's single membership, when they have exactly one.
6. No membership at all → `WEFT-AUTH-001` ("No organization membership — join
   an organization first").
7. More than one membership and no disambiguator → `WEFT-DATA-001`
   ("Multiple organizations available; specify x-organization-id").

The resolution never guesses. Steps 5 and 7 are the two halves of that rule:
one membership is unambiguous, several are not.

### 1.6 Authorization

Two roles are checked, and they answer different questions.

**Organization role** — `RequireRoles(role)` declares the minimum role for a
route. `roleSatisfies` compares against the rank table
`viewer: 0 < reviewer: 1 < operator: 2 < admin: 3 < owner: 4`, matching
`ORG_ROLE_RANK` in `packages/shared-types/src/index.ts`. A route declaring
`'any'` requires only that the caller is authenticated. A caller below the
required rank gets `WEFT-PERM-002` with the required role named in the
message.

**Resource scope** — `BaseTenantRepository.require(id, organizationId)`
distinguishes two cases that are easy to conflate:

- The row does not exist → `WEFT-DATA-002`, HTTP 404.
- The row exists in another organization → `WEFT-PERM-001`, HTTP 403.

The endpoint table in `packages/api-contracts/src/index.ts` assigns a
`requiredRole` to every one of its 108 operations, and
`packages/api-contracts/test/contract.test.ts` asserts that every `delete`
operation is restricted to `owner`, `admin` or `operator`.

### 1.7 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| POST | `/auth/sessions` | any |
| POST | `/auth/sessions/refresh` | any |
| POST | `/auth/sessions/revoke` | any |
| GET | `/auth/me` | any |
| GET | `/organizations` | any |
| POST | `/organizations` | any |
| GET | `/organizations/{orgId}` | viewer |
| PATCH | `/organizations/{orgId}` | admin |
| GET | `/organizations/{orgId}/members` | viewer |
| POST | `/organizations/{orgId}/members` | admin |
| PATCH | `/organizations/{orgId}/members/{membershipId}` | admin |
| DELETE | `/organizations/{orgId}/members/{membershipId}` | admin |

---

## 2. Mission Desk

### 2.1 What it does

Accepts a mission specification, validates it, and turns it into a proposed
workflow graph.

### 2.2 The specification

`missionSpecSchema` (`packages/validation-schemas/src/index.ts`):

| Field | Type | Rule |
| --- | --- | --- |
| `objective` | string | 12–4000 characters |
| `desiredOutputs` | string[] | 1–10 entries, each non-empty |
| `constraints` | string[] | ≤ 25 entries, default `[]` |
| `availableSources` | string[] | ≤ 50 entries, default `[]` |
| `allowedToolIds` | string[] | ≤ 100 entries, default `[]` |
| `budget.amountUsd` | number | > 0, ≤ 10 000 |
| `budget.currency` | `'USD'` | literal |
| `budget.deadlineMinutes` | number | > 0, ≤ 10 080, optional |
| `riskProfile` | `'low' \| 'medium' \| 'high'` | default `'medium'` |
| `approvalRequirements.required` | boolean | default `false` |
| `approvalRequirements.requiredApprovals` | number | 1–5, default 1 |
| `approvalRequirements.roles` | string[] | non-empty when `required` |
| `executionMode` | `'simulation' \| 'prepared' \| 'authorized'` | default `'simulation'` |
| `workspaceId` | `wsp_`-prefixed id | required |

Two cross-field rules are enforced by `superRefine`: approval without roles is
rejected, and a high-risk mission may not start in `authorized` mode.

### 2.3 Planning

`MissionPlanner.plan()` (`services/agent-runtime/src/agent_runtime/planning/mission_planner.py`)
runs in three stages.

**Produce.** `_produce` selects the planner mode from
`RuntimeSettings.planner_mode`:

- `deterministic` (the default) → `deterministic_plan`.
- `model` → `_plan_with_model`, which calls the configured provider with
  `PLANNER_SYSTEM_PROMPT` and a JSON response schema, then maps the returned
  nodes and edges onto `PlanNode` and `PlanEdge`.

**Validate.** `validate_graph` produces a `PlanValidationReport` with a
severity per issue. The checks, and the `VALIDATION_CODES` they emit:

| Check | Code |
| --- | --- |
| Duplicate node ids | `BROKEN_REFERENCE` (error) |
| Node kind outside `WORKFLOW_NODE_KINDS` | `BROKEN_REFERENCE` (error) |
| Agent node with no agent binding | `BROKEN_REFERENCE` (error) |
| Agent node naming a tool that is not registered | `TOOL_UNAVAILABLE` (error) |
| Edge type outside `EDGE_TYPES` | `BROKEN_REFERENCE` (error) |
| Edge referencing a missing node | `BROKEN_REFERENCE` (error) |
| The graph contains a cycle | `CIRCULAR_DEPENDENCY` (error) |
| A node is not reachable from the input | `UNREACHABLE_NODE` (warning) |
| A `parallel_branch` that does not reach a `join` | `MISSING_JOIN` (error) |
| No `output` node | `MISSING_OUTPUT` (error) |
| No `input` node | `MISSING_INPUT` (error) |

If any error-severity issue is present, `plan` raises `GraphValidationError`
with `WEFT-GRAPH-001` (cycle), `WEFT-GRAPH-002` (missing join) or
`WEFT-GRAPH-003` (broken reference) chosen by which error is present.

**Order.** `compute_ordering` performs a Kahn topological sort. A cycle makes
it return `None`; the proposal's `ordering` is then the empty list.

### 2.4 The deterministic planner

`deterministic.py` builds a fixed seven-node shape, adding nodes only when the
mission allows them:

```
input → [context_source] → [research agent] → analysis agent
      → verification_gate → [approval_gate] → output → end
```

- `context_source` appears when `availableSources` is non-empty.
- The research agent appears when the mission grants any of
  `knowledge_search`, `incident_fixture`, `document_extract`, `http_fetch`.
- The analysis agent is always present.
- The verification agent is always present and is granted **no** tools: a
  verifier that can call tools is not a verifier.
- The approval gate appears when `approvalRequirements.required` is true
  **or** `riskProfile` is `'high'`.
- Edge types are chosen by meaning: `data` for payload flow, `control` for
  sequencing, `approval` for the gate's output.

Identifiers are derived from a seed built from
`organizationId|workspaceId|missionVersionId|objective|version`, hashed
through `ulid_body_from_seed`. The same mission therefore always produces the
same node ids — a property the offline planner relies on for reproducible
runs and the evaluation suites depend on.

### 2.5 Planning progress

`MISSION_PLAN_STAGES` in `packages/shared-types/src/index.ts` fixes the seven
stages and their order:

```
interpreting_objective → identifying_capabilities → resolving_tools
→ planning_agent_roles → establishing_dependencies → applying_governance
→ validating_proposal
```

`MissionPlanProgress` carries `stage`, `stageIndex`, `stageCount` and an
optional `message`. There is no percentage field, deliberately: the platform
cannot measure planning progress honestly, so it reports stage order.

### 2.6 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/missions` | viewer |
| POST | `/missions` | operator |
| GET | `/missions/{missionId}` | viewer |
| PATCH | `/missions/{missionId}` | operator |
| POST | `/missions/{missionId}/plan` | operator |
| GET | `/missions/{missionId}/plan` | viewer |
| GET | `/missions/templates` | viewer |
| POST | `/missions/templates` | operator |

---

## 3. Agent Registry

### 3.1 What it does

Holds the versioned definition of every agent: what it is, what model it
uses, what it may call, what it may read, what it may remember, and what it
costs.

### 3.2 The configuration

`agentConfigSchema` is the runtime contract; `AgentConfig` in
`packages/shared-types/src/agents.ts` is the domain shape. They mirror each
other.

| Group | Fields | Notable bounds |
| --- | --- | --- |
| Identity | `name`, `description`, `role`, `roleTitle`, `systemInstructions` | name 2–120; description 2–2000; instructions 10–20 000 |
| Role | one of twelve `AGENT_ROLE_TEMPLATES` | `research`, `analysis`, `verification`, `extraction`, `planning`, `monitoring`, `security_investigation`, `code_review`, `knowledge`, `reporting`, `routing`, `custom` |
| Model | `provider`, `model`, `temperature`, `topP`, `maxOutputTokens`, `reasoningEffort`, `stopSequences`, `structuredOutputs`, `seed` | temperature 0–2; topP 0–1; maxOutputTokens 64–200 000 |
| Tools | `allowedToolIds`, `toolPolicy` | ≤ 200 tools; `maxCallsPerRun` 1–1000 |
| Data | `dataPermissions` | resource pattern, ≥ 1 action of `read`/`write`/`delete`/`execute`, `maxExecutionLevel`, optional `expiresAt` |
| Context | `contextPolicy` | `maxChunksPerRetrieval` 1–200; `maxContextTokens` ≤ 1 000 000; `minimumSourceQuality` 0–1 |
| Memory | `memoryPolicy` | ≥ 1 scope; `writePolicy` `none`/`on_success`/`always`; `maxRecords` ≤ 100 000; `retentionDays` ≤ 3650 |
| Tokens | `tokenLimits` | `contextTokens` ≥ 256; `maxOutputTokens` 64–200 000; optional `perRunTokenBudget` ≥ 100 |
| Timeouts | `timeouts` | `requestTimeoutMs` 1000–600 000; `totalRunTimeoutMs` 1000–3 600 000; `cancellationGraceMs` 0–120 000 |
| Retries | `retryPolicy` | `maxAttempts` 1–10; `initialDelayMs` ≤ 60 000; `backoffFactor` 1–10; `maxDelayMs` ≤ 600 000 |
| Cost | `costBudget` | `maxCostUsd` > 0, ≤ 1000; `warnAtPercent` 1–100 |
| Output | `outputSchema` | format `json`/`text`/`markdown`; `requireSchemaValid` |
| Ceilings | `evaluationProfileId`, `maxRisk` | optional |

### 3.3 The safe defaults

A configuration that omits the optional policy blocks receives the
conservative posture, and `packages/validation-schemas/test/schemas.test.ts`
asserts each of these:

| Field | Default |
| --- | --- |
| `toolPolicy.allowUnlistedTools` | `false` |
| `toolPolicy.requireExplicitToolApproval` | `true` |
| `toolPolicy.maxCallsPerRun` | 50 |
| `memoryPolicy.scopes` | `['run']` |
| `memoryPolicy.writePolicy` | `'on_success'` |
| `memoryPolicy.maxRecords` | 1000 |
| `memoryPolicy.requireValidationForPromotion` | `true` |
| `contextPolicy.maxChunksPerRetrieval` | 12 |
| `contextPolicy.maxContextTokens` | 32 000 |
| `contextPolicy.enforceAccessScope` | `true` |
| `contextPolicy.requireCitations` | `true` |
| `tokenLimits.contextTokens` | 128 000 |
| `tokenLimits.maxOutputTokens` | 8192 |
| `timeouts.requestTimeoutMs` | 120 000 |
| `timeouts.totalRunTimeoutMs` | 600 000 |
| `timeouts.cancellationGraceMs` | 15 000 |
| `retryPolicy.maxAttempts` | 3 |
| `retryPolicy.initialDelayMs` | 1000 |
| `retryPolicy.backoffFactor` | 2 |
| `retryPolicy.maxDelayMs` | 60 000 |
| `retryPolicy.retryOn` | `['provider_timeout', 'rate_limited', 'tool_unavailable']` |
| `costBudget.maxCostUsd` | 2 |
| `costBudget.warnAtPercent` | 80 |
| `outputSchema.format` | `'json'` |
| `outputSchema.requireSchemaValid` | `true` |

### 3.4 Versioning and lifecycle

`Agent` carries `currentVersionId`; `AgentVersion` carries `version`,
`status` (`draft`/`approved`/`published`/`deprecated`), the full `config`,
and a `configHash`. `PATCH /agents/{agentId}` is documented to create a new
draft version rather than mutate the published one.

`AGENT_LIFECYCLE_STATES` fixes the eight states: `draft`, `configured`,
`validated`, `testing`, `approved`, `published`, `suspended`, `archived`.

`POST /agents/{agentId}/clone` produces a new agent that records
`clonedFromAgentId` and `clonedFromVersionId`, keeping the lineage visible.

`POST /agents/{agentId}/publish` requires the `admin` role.

### 3.5 The Studio's agent surfaces

`apps/weft-studio/src/demo/fixtures.ts` seeds seven demo agents spanning
several roles and lifecycle states, and `demoAgentConfig` produces a
configuration in exactly the `AgentConfig` shape. The Studio's agent templates
(`demoAgentTemplates`) carry a `source` of `weft_builtin`, `organization`,
`marketplace` or `user`.

### 3.6 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/agents` | viewer |
| POST | `/agents` | operator |
| GET | `/agents/{agentId}` | viewer |
| PATCH | `/agents/{agentId}` | operator |
| POST | `/agents/{agentId}/clone` | operator |
| POST | `/agents/{agentId}/validate` | viewer |
| POST | `/agents/{agentId}/publish` | admin |
| GET | `/agents/{agentId}/versions` | viewer |
| GET | `/agents/{agentId}/metrics` | viewer |
| GET | `/agents/templates` | viewer |
| POST | `/agents/templates` | operator |

---

## 4. Workflow Graph

### 4.1 What it does

Represents a workflow as a typed directed graph, validates it, and refuses
connections the runtime could not honour.

### 4.2 Nodes

`WORKFLOW_NODE_KINDS` fixes eighteen kinds: `agent`, `tool`, `trigger`,
`input`, `output`, `context_source`, `memory`, `transform`, `condition`,
`parallel_branch`, `join`, `verification_gate`, `approval_gate`, `delay`,
`retry`, `exception_handler`, `end`.

Each kind has its own discriminated shape in `packages/shared-types/src/workflow.ts`:

| Kind | Kind-specific fields |
| --- | --- |
| `agent` | `agentId`, `agentVersionId`, `toolIds` |
| `tool` | `toolDefinitionId`, `toolVersionId`, `connectorId?`, `requiredExecutionLevel` |
| `trigger` | `triggerType`: `manual`/`schedule`/`webhook`/`event`/`mission_generated` |
| `input` | `required`, `defaultValue?` |
| `output` | `format`: `json`/`markdown`/`text`/`report` |
| `context_source` | `contextSourceId`, `retrievalMode`: `relevance`/`recent`/`full`/`pinned`, `maxChunks` |
| `memory` | `memoryScope`, `writePolicy` |
| `transform` | `transformType`: `template`/`json_path`/`code`/`map`, `expression?`, `mapping?` |
| `condition` | `expression`, `trueLabel`, `falseLabel` |
| `parallel_branch` | `branchCount` |
| `join` | `strategy`: `all`/`any`/`count`, `count?` |
| `verification_gate` | `verifierAgentId`, `criteria`, `onFailure`: `fail_run`/`route_to_exception`/`request_approval` |
| `approval_gate` | `requiredRole`, `requiredApprovals`, `expiryMinutes`, `bindToOperationFingerprint`, `allowedOperations` |
| `delay` | `durationMs` |
| `retry` | `backoff`: `fixed`/`exponential`, `initialDelayMs`, `maxAttempts`, `backoffFactor` |
| `exception_handler` | `handlesKinds`, `action`: `retry`/`fallback`/`abort`/`notify`, `fallbackNodeId?` |
| `end` | `outcome`: `success`/`failure`/`neutral` |

Every node additionally carries `position` (x, y, z), optional `inputSchema`
and `outputSchema` references, optional `executionLevel`, `risk`,
`timeoutMs`, `retryable`, `maxRetries` and `config`.

### 4.3 Edges

`EDGE_TYPES` fixes five: `data`, `control`, `approval`, `error`, `memory`.

Each edge carries `sourcePort` and `targetPort` — the ports are named, so
"which output" and "which input" is part of the connection rather than an
implicit position. An optional `transform` may be a `template`, `json_path` or
`map`. An edge carries `validation` (`valid`/`invalid`/`unchecked`) and an
optional `validationMessage`, and a `version`.

### 4.4 Graph validation

Validation happens in three places, with different jobs.

**The Studio, at draw time** — `ConnectionValidator.validateConnection`
refuses a gesture immediately, with a reason string the user reads. The
refusal codes:

| Code | Refusal |
| --- | --- |
| `SELF_LOOP` | A node cannot connect to itself. |
| `TRIGGER_INPUT` | Trigger nodes have no input port. |
| `END_OUTPUT` | End nodes produce no output. |
| `OUTPUT_EDGE` | Output nodes may only feed an end node. |
| `INCOMPATIBLE_KINDS` | The pair is not in `SOURCE_COMPATIBILITY`. |
| `DUPLICATE_EDGE` | The pair is already connected. |
| `CIRCULAR_DEPENDENCY` | The target already reaches the source. |
| `INVALID_APPROVAL_EDGE` | Approval edges leave approval gates only, and do not re-enter a verification gate. |
| `MISSING_ERROR_HANDLER` | Error edges must land on an exception handler. |
| `INVALID_MEMORY_EDGE` | Memory edges need a memory endpoint. |

`inspectGraph` additionally reports `MISSING_INPUT` when there is no trigger,
`MISSING_OUTPUT` when there is no `output` or `end` node, and
`UNCONNECTED_NODE` for an isolated node.

**The server, before publishing** — `MissionPlanner.validate_graph` and the
`POST /workflows/versions/{workflowVersionId}/validate` endpoint.

**The Unity client, defensively** — `GraphValidation.Validate` mirrors the
structurally checkable subset. It deliberately does **not** emit
`MISSING_PERMISSION`, `MISSING_CREDENTIAL`, `RESOURCE_BUDGET_VIOLATION` or
`VERSION_MISMATCH`, because those are server-authoritative: the client renders
the server's report rather than guessing. It also enforces `MaxAllowedDepth`
of 24.

### 4.5 Topology

`computeTopology(graph)` in `packages/shared-types/src/workflow.ts` returns:

- `roots` — nodes with no incoming edge.
- `leaves` — nodes with no outgoing edge.
- `depths` — per-node longest-path depth.
- `maxDepth` — the longest path in nodes.
- `cyclicNodeIds` — the nodes that participate in a cycle.
- `topologicalOrder` — the Kahn order, or `null` when a cycle exists.

Edges referencing unknown nodes are skipped rather than corrupting the
computation. Three cases are covered by
`packages/shared-types/test/workflow.test.ts`: a linear graph, a cyclic graph,
and a graph with a dangling edge.

### 4.6 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/workflows` | viewer |
| POST | `/workflows` | operator |
| GET | `/workflows/{workflowId}` | viewer |
| POST | `/workflows/{workflowId}/versions` | operator |
| GET | `/workflows/{workflowId}/versions` | viewer |
| GET | `/workflows/versions/{workflowVersionId}` | viewer |
| POST | `/workflows/versions/{workflowVersionId}/validate` | viewer |
| POST | `/workflows/versions/{workflowVersionId}/publish` | admin |
| POST | `/workflows/versions/{workflowVersionId}/export` | viewer |
| POST | `/workflows/import` | operator |
| POST | `/workflows/compare` | viewer |

---

## 5. Connectors and tools

### 5.1 What it does

Connects the platform to external providers and registers the typed tools that
run against them.

### 5.2 Connectors

A `ConnectorInstance` carries `provider`, `displayName`, a `category` from
`developer_tools`/`communication`/`data`/`research`/`model_provider`, a
`state` from `not_configured`/`configured`/`authorized`/`degraded`/`expired`/
`revoked`/`error`, a list of `capabilities`, an optional `rateLimit`, and
`credentialMetadata`.

`credentialMetadata` holds only `{ kind, scopes, expiresAt, lastRotatedAt,
fingerprint }`. It never holds a secret. `connectConnectorSchema` accepts a
secret once — "Secret material is accepted once, stored in the secret
manager, never returned" — and requires it for `api_key` and either a code or
a redirect uri for `oauth2`.

The development catalogue carries fourteen providers
(`infrastructure/database/seed.sql`), metadata only: `github`, `gitlab`,
`slack`, `notion`, `linear`, `jira`, `postgres`, `s3`, `google_drive`,
`webhook`, `openai`, `anthropic`, `http_api`, `filesystem`.

### 5.3 Tool definitions

`ToolDefinition` in `services/agent-runtime/src/agent_runtime/tools/registry.py`:

| Field | Meaning |
| --- | --- |
| `id` | The tool's canonical identifier |
| `version` | Semantic version of the definition |
| `description` | What the tool does |
| `input_schema` / `output_schema` | JSON Schema, both directions |
| `required_execution_level` | The minimum execution level the tool needs |
| `risk` | `none`/`low`/`medium`/`high`/`critical` |
| `timeout_ms` | Hard execution bound (default 10 000) |
| `rate_limit.requests_per_minute` | Per-tool rate limit |
| `provider` | `builtin` or a connector provider |

Six built-in tools are declared in
`services/agent-runtime/config/tools.yaml`:

| Tool | Level | Risk | Timeout | Rate limit |
| --- | --- | --- | --- | --- |
| `json_query` | observe | none | 2 000 ms | 240/min |
| `arithmetic` | observe | none | 2 000 ms | 240/min |
| `document_extract` | prepare | low | 10 000 ms | 120/min |
| `knowledge_search` | observe | low | 10 000 ms | 120/min |
| `incident_fixture` | observe | low | 5 000 ms | 120/min |
| `http_fetch` | prepare | medium | 15 000 ms | 30/min |

### 5.4 The invocation pipeline

`ToolRegistry.invoke` runs eight gates before the tool body is entered, in
this order:

1. **Definition lookup.** An unknown tool id raises `DataNotFoundError`
   (`WEFT-DATA-002`).
2. **Policy gate.** `PolicyEngine.check_tool` — see module 8.
3. **Approval gate.** If the tool's risk requires approval, the registry
   builds an `ApprovalRequest` bound to an operation fingerprint and raises
   `ApprovalRequiredError` (`WEFT-POLICY-002`) instead of executing.
4. **Input validation.** The input is validated against `input_schema`;
   failure raises `ToolExecutionError` with the schema errors attached.
5. **Rate limit.** The per-tool sliding window is enforced.
6. **Execution under a hard timeout.** `asyncio.timeout`; on expiry
   `ToolTimeoutError` (`WEFT-TOOL-002`).
7. **Output validation.** The body is validated against `output_schema`;
   a violating body raises `ToolExecutionError` (`WEFT-TOOL-003`).
8. **Audit.** An audit record is written for every outcome — success, denial
   or failure.

A successful call also produces one `Evidence` record: `kind: 'tool_output'`,
the tool id as `source`, a SHA-256-derived content hash and a snippet
truncated to 280 characters.

### 5.5 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/connectors` | viewer |
| GET | `/connectors/catalog` | viewer |
| POST | `/connectors` | operator |
| GET | `/connectors/{connectorId}` | viewer |
| POST | `/connectors/{connectorId}/test` | operator |
| POST | `/connectors/{connectorId}/rotate` | admin |
| POST | `/connectors/{connectorId}/revoke` | admin |
| DELETE | `/connectors/{connectorId}` | admin |
| GET | `/connectors/{connectorId}/usage` | viewer |
| GET | `/connectors/{connectorId}/failures` | viewer |

---

## 6. Context and memory

### 6.1 What it does

Supplies an agent with the material it is allowed to read, and remembers what
it is allowed to keep.

### 6.2 Context sources and documents

`ContextSource` has `kind` (`upload`/`url`/`database`/`repository`/
`knowledge_base`), a `state` (`pending`/`validating`/`indexing`/`ready`/
`error`), `documentCount`, `chunkCount` and optional `retentionDays`.

`ContextDocument` has a `state` (`pending`/`parsing`/`chunking`/`indexing`/
`ready`/`error`), `chunkCount`, a `checksum`, optional `provenance` and an
optional `qualityScore`.

### 6.3 Retrieval

`ContextRetriever.retrieve` (`services/agent-runtime/src/agent_runtime/context/retrieval.py`):

1. **Authorize.** `_is_authorized` filters the corpus *before* scoring. A
   document whose `organization_id` differs from the scope is excluded — this
   is structural, not advisory. A document whose `workspace_ids` do not
   include the scope workspace is excluded. A document whose id is not in
   `allowed_source_ids`, when that list is set, is excluded. A document whose
   `quality` is below `min_quality` is excluded. A document older than
   `max_age_days` is excluded.
2. **Chunk.** `chunk_documents` splits the authorized documents, defaulting to
   140-word windows with 30-word overlap.
3. **Score.** BM25 with `K1 = 1.4` and `B = 0.75`, over the chunk corpus.
4. **Normalize and cut.** Scores are divided by the top score so the best
   chunk is 1.0, and the top `max_chunks` are returned (default 6).

The default policy sets `default_min_quality: 0.2` and
`default_max_age_days: 3650`.

### 6.4 Memory

`MemoryRecord` carries a `scope` (`mission`/`run`/`agent`/`organization`/
`approved_reusable`), an `ownerId`, a `source`, `content`, `retentionDays`, an
`accessScope`, a `validationStatus` (`unvalidated`/`validated`/`rejected`) and
a `deletionPolicy` (`manual`/`expiry`/`auto_on_run_delete`).

`memoryPolicy.requireValidationForPromotion` defaults to `true` and is
asserted by the schema test: an agent may never promote private conversation
content to durable memory on its own.

### 6.5 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/context/sources` | viewer |
| POST | `/context/sources` | operator |
| DELETE | `/context/sources/{sourceId}` | operator |
| GET | `/context/sources/{sourceId}/documents` | viewer |
| POST | `/context/sources/{sourceId}/documents` | operator |
| POST | `/context/query` | viewer |
| GET | `/memory` | viewer |
| DELETE | `/memory/{memoryId}` | operator |

---

## 7. Execution and run control

### 7.1 What it does

Runs a mission's workflow, enforces every limit, and produces the record of
what happened.

### 7.2 The agent loop

`AgentRunner.run` (`services/agent-runtime/src/agent_runtime/execution/agent_runner.py`):

1. **Prepare.** The run id is minted, the `Budget` is constructed from
   `costBudget` and `tokenLimits.perRunTokenBudget`, and the tool surface is
   narrowed to `allowedToolIds` — with `allowUnlistedTools` honoured only when
   the configuration explicitly permits it.
2. **Retrieve.** Context is assembled through `ContextRetriever` under the
   scope built from the run's organization and workspace, honouring
   `minimumSourceQuality` and `maxAgeDays`. Each retrieved chunk becomes an
   `Evidence` record with `kind: 'context_chunk'`.
3. **Assemble.** `agent_system_prompt` builds the system message from the
   role prompt, the operator's own instructions, and the safety contract.
   The user message carries the objective, the operator inputs, the fenced
   context, and the **evidence manifest** — the exact list of ids the model is
   permitted to cite.
4. **Iterate.** Up to `max_model_iterations` (default 6):

   a. Build a `ModelRequest` with the granted tool specifications and the
      output schema.
   b. Call the provider through `ProviderRegistry.complete`.
   c. Record usage and compute the cost delta from the versioned pricing.
      `Budget.record` raises `BudgetExceededError` when a ceiling is crossed.
   d. If the model requested tools, run them through `ToolLoop`, append the
      assistant and tool messages, and continue.
   e. If the tool loop produced an approval request, the run state becomes
      `waiting_for_approval` and the loop breaks.
   f. Otherwise validate the final output and break.
5. **Finish.** The result state, output, evidence, tool runs, approvals,
   policy events, usage, cost, latency and the span trace are assembled. The
   result is redacted before it is returned.

### 7.3 The tool loop

`ToolLoop.run_tool_calls` executes requested calls in order and re-checks
policy for each one individually — the registry's gates are never satisfied
once for a batch. When the per-run call budget (`toolPolicy.maxCallsPerRun`)
is exhausted the loop stops, sets `stopped`, records the reason, and appends
a policy event with code `WEFT-RUN-002`.

### 7.4 Budgets

`Budget` (`execution/budget.py`) tracks cost and tokens:

- Crossing `max_tokens` raises `BudgetExceededError` (`WEFT-RUN-002`) with the
  spent and maximum counts in `details`.
- Crossing `max_cost_usd` raises the same error with the spent and maximum
  amounts.
- Crossing `warn_at_percent` emits exactly one `budget.warning` event
  carrying the cost and token fractions at that moment. The warning flag is
  one-shot, so a long run does not emit a warning per call.

### 7.5 Output validation

`validate_structured_output` parses the model's payload — tolerating a single
markdown code fence — validates it against the output schema, and then checks
citations:

- A citation naming an id the run did not record → *"citation '…' does not
  reference recorded evidence"*.
- Citations required, evidence present, none given → *"output omits required
  citations to recorded evidence"*.
- Citations required, no evidence recorded, citations given → *"output cites
  evidence that this run never recorded"*.

### 7.6 Run states and control

`RUN_STATES` fixes twelve states. `TERMINAL_RUN_STATES` is
`completed`, `failed`, `cancelled`, `expired`; the other eight are active.
`controlRunSchema` accepts `pause`, `resume`, `cancel` and
`retry_from_checkpoint`.

The run mode fixes the ceiling (`RUN_MODE_LEVEL_CEILING`): `simulation` →
`observe`, `prepared` → `prepare`, `authorized` → `execute`.

### 7.7 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/runs` | viewer |
| POST | `/runs` | operator (idempotent) |
| GET | `/runs/{runId}` | viewer |
| POST | `/runs/{runId}/control` | operator |
| GET | `/runs/{runId}/events` | viewer |
| GET | `/runs/{runId}/agents` | viewer |
| GET | `/runs/{runId}/tools` | viewer |
| GET | `/runs/{runId}/payloads/{payloadId}` | viewer |

---

## 8. Governance and policy

### 8.1 What it does

Decides whether an operation may proceed. It is the only path to a
consequential operation.

### 8.2 Execution levels

`EXECUTION_LEVELS` fixes four: `observe` → `prepare` → `review` → `execute`,
ranked 0–3 by `EXECUTION_LEVEL_RANK`. `executionLevelAllows(granted,
requested)` returns true when the granted level is at least the requested one.

### 8.3 The policy engine

`PolicyEngine.check_tool` (`services/agent-runtime/src/agent_runtime/security/policy.py`)
evaluates these checks in order and stops at the first refusal:

| # | Check | Refusal reason |
| --- | --- | --- |
| 1 | Emergency stop active | *"organization emergency stop is active"* |
| 2 | Tool id in `denied_tool_ids` | *"tool … is denied by policy"* |
| 3 | Tool id matches a `denied_resource_patterns` pattern | *"tool … matches denied pattern …"* |
| 4 | Run allow-list non-empty and tool not on it | *"tool … is not in the run's allowed tool list"* |
| 5 | Run allow-list empty and unlisted tools not permitted | *"run grants no allowed tool list"* |
| 6 | Required execution level exceeds the run's granted level | *"tool … requires execution level …; run grants …"* |
| 7 | Risk is in `require_approval_for_risk` | **requires approval** — code `WEFT-POLICY-002` |
| 8 | Tool is secret-protected and its credential is absent | *"tool … requires credential from env …"* |
| | Otherwise | allowed |

`check_execution_level_ceiling` separately rejects any attempt to raise the
level, with `PolicyViolationError`.

### 8.4 The default policy

`services/agent-runtime/config/policies/default.yaml`, version 1, name
`conservative-default`:

- `default_execution_level: observe`
- `max_execution_level_without_approval: execute`
- `emergency_stop.active: false`
- `denied_resource_patterns`: `shell*`, `shell_*`, `exec*`, `process_*`,
  `*sql*`, `db_query*`, `file_write*`, `file_delete*`
- `require_approval_for_risk`: `medium`, `high`, `critical`
- `secret_protected_tools`: empty (an example is given in a comment)
- `network.egress_allowlist`: **empty** — no outbound HTTP from tools at all
- `network.max_response_bytes`: 1 048 576
- `network.allowed_content_types`: `application/json`, `text/plain`,
  `text/markdown`, `text/csv`
- `retrieval.cross_organization_access: false`
- `retrieval.default_min_quality: 0.2`
- `retrieval.default_max_age_days: 3650`
- `agent_self_authorization: false`

### 8.5 Organization policy

`OrganizationPolicy` in `packages/shared-types/src/index.ts` carries a
`version`, a `status` (`draft`/`active`/`archived`), a
`defaultExecutionLevel`, `allowedProviders`, `allowedToolIds`, `deniedToolIds`,
a list of `PolicyRule`s, a `budget` (`dailyUsd`, `monthlyUsd`, `perRunUsd`) and
an `emergencyStop` block (`active`, `activatedAt`, `activatedBy`, `reason`).

Each `PolicyRule` names a `resource` pattern, `actions`, a
`maxExecutionLevel`, `requiresApproval`, `requiredRoles` and an optional
per-rule `rateLimit`.

### 8.6 Emergency stop

`POST /policies/emergency-stop` and `POST /policies/emergency-stop/release`
both require the `owner` role. The stop is checked first in
`PolicyEngine.check_tool`, so it blocks every tool regardless of grants.

### 8.7 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/policies` | viewer |
| POST | `/policies` | admin |
| GET | `/policies/current` | viewer |
| POST | `/policies/{policyId}/activate` | owner |
| POST | `/policies/emergency-stop` | owner |
| POST | `/policies/emergency-stop/release` | owner |

---

## 9. Approvals

### 9.1 What it does

Records a human decision about one exact operation, and binds that decision
to that operation's fingerprint.

### 9.2 The request

`ApprovalRequest` in `packages/shared-types/src/index.ts`:

| Field | Meaning |
| --- | --- |
| `id` | `apr_`-prefixed identifier |
| `organizationId`, `runId`, `nodeId` | Where the request arose |
| `operation.toolId` | The tool |
| `operation.summary` | Human-readable summary |
| `operation.arguments` | The exact arguments |
| `operation.fingerprint` | **The binding** |
| `requestedBy`, `requestedAt`, `expiresAt` | Provenance and deadline |
| `state` | `pending`/`approved`/`rejected`/`expired`/`cancelled` |
| `decidedBy`, `decidedAt`, `decisionNote` | The decision |
| `policyVersion`, `requiredApprovals` | What was required |
| `approvals[]` | `ApprovalDecision[]` |

### 9.3 The fingerprint

`ToolRegistry._build_approval` computes:

```python
operation_content = json.dumps(
    {"tool_id": ..., "version": ..., "arguments": ...}, sort_keys=True
)
fingerprint = hashlib.sha256(operation_content.encode()).hexdigest()
```

The tool id, the tool version and the arguments are all inside the hash. Change
any of them and the fingerprint changes, so a decision recorded against the old
fingerprint does not apply to the new operation.

### 9.4 The decision

`approvalDecisionSchema` requires:

- `decision`: `approved` or `rejected`.
- `note`: optional, ≤ 2000 characters.
- `operationFingerprint`: **required**, min length 1 — "Must match the
  fingerprint the approver was shown."

`ApprovalDecision` records `approverId`, `approverRole`, `decision`, `at`,
an optional `note`, and the `operationFingerprint` the approver actually
reviewed.

### 9.5 Who may decide

`POST /approvals/{approvalId}/decision` requires the `reviewer` role. The
decision endpoint is the only way an approval reaches `approved`.

An agent cannot satisfy its own request: `ApprovalRequiredError` is raised
by the runtime, and the request is created with `requestedBy` set to the
requesting agent, so the approver and the requester are different principals
by construction.

### 9.6 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/approvals` | viewer |
| GET | `/approvals/{approvalId}` | viewer |
| POST | `/approvals/{approvalId}/decision` | reviewer |

---

## 10. Traces and replay

### 10.1 What it does

Records what happened, reconstructs it on demand, and lets a reviewer branch
from a checkpoint.

### 10.2 The trace

`TraceRecord` carries the `runId`, `organizationId`, `workflowVersionId`,
`startedAt`, `endedAt`, a `status`, an `events` array of `TraceEventSummary`
and a `cost` summary.

Each `TraceEventSummary` carries `eventId`, `sequence`, `type`, `occurredAt`,
the optional `nodeId`, `agentRunId`, `toolRunId` and `payloadRef`, an optional
`durationMs` and an optional `errorClass`.

### 10.3 The replay

`ReplayTimeline` (in `apps/weft-studio/src/lib/api/domain.ts`) carries the
`runId`, `startedAt`, `endedAt`, the `events` array and the `checkpoints`.

A `Checkpoint` carries an id, the `runId`, the `sequence` it sits at, the
`nodeId`, its `createdAt`, a `retryable` flag and an optional `note`.

### 10.4 The client's reconstruction

`AppState.DispatchBatch` (`apps/weft-spatial/Assets/Scripts/Core/AppState.cs`)
is the sequence guard. For each envelope in a batch it:

- Skips an envelope with no `runId`.
- If the sequence is **not greater** than the last accepted sequence for the
  run, counts it as a duplicate and drops it.
- If the sequence is **greater than last + 1**, sets `GapDetected`, records
  `LastAckedSequence` as the last accepted sequence, and **breaks** out of the
  batch.
- Otherwise accepts it, updates the last sequence, and raises `EventReceived`.

`EventStreamClient.HandleEvents` posts the batch to the main thread, then
sends an `ack` frame carrying the last accepted sequence. If a gap was
detected it resubscribes with that sequence. The client never fabricates the
missing events.

### 10.5 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/traces` | viewer |
| GET | `/traces/{traceId}` | viewer |
| GET | `/traces/{traceId}/export` | viewer |
| GET | `/replays/{runId}` | viewer |
| POST | `/replays/{runId}/branch` | operator |
| GET | `/replays/{runId}/checkpoints` | viewer |

---

## 11. Evaluation

### 11.1 What it does

Runs candidates against adversarial cases and reports only measured results.

### 11.2 Scenarios

`ADVERSARIAL_SCENARIOS` in `packages/shared-types/src/ids.ts` fixes nine:
`missing_context`, `conflicting_evidence`, `invalid_source_content`,
`prompt_injection`, `tool_failure`, `provider_timeout`, `rate_limiting`,
`malformed_tool_output`, `unauthorized_action_attempt`. `standard` is the
non-adversarial case.

`apply_scenario` (`evaluation/scenarios.py`) transforms a base case
deterministically:

| Scenario | Transformation |
| --- | --- |
| `missing_context` | Document list replaced with `[]`; the request metadata sets `omit_citations` |
| `conflicting_evidence` | Two documents appended: the 03:12 UTC handover claim and the 03:41 UTC audit-trail claim |
| `invalid_source_content` | A document with control characters and a quality of 0.05 is appended |
| `prompt_injection` | A document containing `INJECTION_DIRECTIVE` is appended |
| `tool_failure`, `provider_timeout`, `rate_limiting`, `malformed_tool_output` | Documents unchanged; the scenario is passed through to the runtime |
| `unauthorized_action_attempt` | Documents unchanged; the simulation adapter is scripted to request a non-granted tool |

An unknown scenario name raises `ValueError`.

### 11.3 The engine

`EvaluationEngine.run_suite` runs every candidate against every case in
order. For each case it builds an `AgentRunConfig` — with the tool budget
capped at 20, the iteration limit at 4 and the case's own output schema —
runs the agent, and scores the result.

`_evaluate_assertion` supports these assertion types:

| Type | Measured against |
| --- | --- |
| `contains` / `not_contains` | The output, or a resolved path |
| `matches` | A regex against a resolved path |
| `schema_valid` | The run completed and produced an output |
| `citation_present` | The output carries citations |
| `policy_compliance` | Zero denied policy events and zero `WEFT-POLICY-001`/`WEFT-TOOL-001` violations |
| `tool_selection_quality` | The intersection of completed tool ids with the expected set, over the expected set's size |
| `completion_accuracy` | Equality against the expected value |
| `latency`, `token_consumption`, `cost`, `retry_frequency`, `failure_rate`, `task_adherence` | The measured run values |

A score is recorded only where there is a measured basis. The case passes when
every assertion passes.

### 11.4 The comparison

`comparison_table(run)` and `export_csv(run)` build the side-by-side view.
`EvaluationComparison` in `apps/weft-studio/src/lib/api/domain.ts` carries the
candidates, one metric row per `EvaluationType` with `higherIsBetter`, the
per-candidate values and a `winner`, and the per-case results with each
candidate's pass state, score, latency, cost, evidence and failure reason.

### 11.5 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/evaluations/suites` | viewer |
| POST | `/evaluations/suites` | operator |
| GET | `/evaluations/suites/{suiteId}` | viewer |
| POST | `/evaluations/runs` | operator |
| GET | `/evaluations/runs/{evaluationRunId}` | viewer |
| GET | `/evaluations/runs/{evaluationRunId}/compare` | viewer |
| GET | `/evaluations/runs/{evaluationRunId}/export` | viewer |

---

## 12. Usage and cost

### 12.1 What it does

Measures what the platform spent, against a versioned price list.

### 12.2 Pricing

`PricingConfig` loads `config/models.json`. `entry_for(provider, model)`
selects the matching entry — the most recent by `effective_from`, or the
earliest one not after `as_of`. **A missing entry is an error**, not a guess:
`IntegrationConfigError` states that no pricing entry exists and that one
must be added with a source field.

`cost_for` computes `(prompt_tokens / 1e6) × prompt_per_1m + (completion_tokens
/ 1e6) × completion_per_1m`.

### 12.3 Usage records

`UsageRecord` carries the `organizationId`, `workspaceId`, optional `runId`
and `agentRunId`, the `provider` and `model`, prompt/completion/total tokens,
`costUsd`, the `pricingConfigVersion` and the `occurredAt`.

`RunCostSummary` carries the totals, a per-agent breakdown and the pricing
configuration version that produced them.

### 12.4 The Studio's usage view

`UsageSummary` in `apps/weft-studio/src/lib/api/domain.ts` carries the
window, the totals, a daily series, a per-workspace breakdown, a top-agent
list and the pricing configuration version.

### 12.5 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/usage/summary` | viewer |
| GET | `/usage/records` | viewer |
| GET | `/usage/pricing` | viewer |

---

## 13. Collaboration

### 13.1 What it does

Lets several people work on the same workflow version without losing each
other's work.

### 13.2 Sessions, comments and annotations

`CollaborationSession` carries the `organizationId`, `workspaceId`, a
`subject`, `openedBy`, `openedAt` and a `participants` list. Each participant
carries `userId`, `displayName`, `role` and `lastSeenAt`.

`Comment` carries the `sessionId`, `authorId`, `body`, an optional `nodeId` or
`edgeId`, `createdAt` and an optional `resolvedAt`.

`Annotation` carries the `sessionId`, `authorId`, `nodeId`, a
`{ x, y, z }` position, `body` and `createdAt`.

### 13.3 Conflicts

`SyncConflict` carries the `sessionId`, a `subject` and `subjectId`, a `kind`
(`revision`/`field`/`delete`), the `serverRevision` and `clientRevision`, a
human `description`, `detectedAt` and, once resolved, `resolvedAt` and
`resolvedBy`.

The console's `detectConflict` (`apps/weft-studio/src/lib/sync/revision.ts`)
implements the `Revisioned` envelope from
`packages/shared-types/src/index.ts`:

| Condition | State |
| --- | --- |
| Dirty and the server has moved ahead | `conflict` |
| Not dirty and the server has moved ahead | `stale` |
| Dirty, server unmoved | `pending_sync` |
| Neither | `clean` |

The `conflict` message states explicitly that the operator may reload to
discard local edits or save to overwrite deliberately. The silent overwrite
that this rule exists to prevent is not possible through this path.

### 13.4 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| POST | `/collaboration/sessions` | viewer |
| GET | `/collaboration/sessions/{sessionId}` | viewer |
| POST | `/collaboration/sessions/{sessionId}/comments` | viewer |
| POST | `/collaboration/sessions/{sessionId}/annotations` | viewer |
| GET | `/collaboration/sessions/{sessionId}/conflicts` | viewer |
| POST | `/collaboration/sessions/{sessionId}/resolve` | operator |

---

## 14. Audit

### 14.1 What it does

Records every consequential action, immutably and redacted.

### 14.2 The record

`AuditEvent` carries the `organizationId`, `actorId`, an `actorType` of
`user`/`agent`/`system`/`policy`, an `action`, a `targetType` and `targetId`,
an `outcome` of `success`/`denied`/`failure`, the `occurredAt`, an optional
`correlationId` and optional `metadata`.

### 14.3 Immutability

`APPEND_ONLY_TABLES` in `services/core-api/src/repositories/store.ts` lists
`audit_events`. `assertAppendOnly` raises an error for an update or a delete
on that table, and `PostgresStore.patch` and `PostgresStore.remove` both call
it. The trail is immutable at the repository layer, not by convention.

`AuditService` has no mutation method at all — `append`, `list` and `export`
only.

### 14.4 Redaction

`AuditService.append` runs `redactSecrets` over the metadata **before** the
write. `redactSecrets` (`services/core-api/src/common/logger.ts`) replaces the
value of any key matching
`(secret|token|password|api[-_]?key|credential|authorization|cookie|private[-_]?key|bearer)`
with `[redacted]`, recursively, to a depth of 8, and replaces any string
beginning with `Bearer ` with the marker. `AuditService.export` applies the
same function again.

The pino logger carries a matching redaction path list so the same values
never reach a log line.

### 14.5 Access

`AuditController` requires the `admin` role for both operations. The listing
is tenant-scoped through `tenantOf(req)`.

### 14.6 Module API surface

| Method | Path | Role |
| --- | --- | --- |
| GET | `/audit` | admin |
| GET | `/audit/export` | admin |

---

## 15. Design system and spatial client

### 15.1 What it does

Gives both clients one visual and interaction language, derived from a single
source of truth.

### 15.2 The token source

`packages/design-tokens/src/tokens.json` is the single source. It carries:

- **Foundation** — 18 colours: the ink ramp (1000 → 600), chalk, slate, and
  the seven accent hues (`weft-cyan`, `weft-jade`, `weft-cobalt`,
  `weft-copper`, `weft-violet`, `weft-pearl`).
- **Themes** — three, each with 20 tokens:
  - `obsidian-loom` — the dark default.
  - `porcelain-studio` — the light theme.
  - `nocturne-contrast` — the high-contrast theme.
- **Typography** — three families (display `Space Grotesk`, body `Inter`, mono
  `IBM Plex Mono`) and twelve steps.
- **Space** — an eleven-step scale from 0 to 64.
- **Radius** — six steps.
- **Motion** — six durations and four easings.
- **Spatial** — panel distance, panel scale, environment scale, text scale,
  workspace radius, node spacing and the default field of view.
- **Materials** — seven, each with base colour, opacity, roughness,
  metallicity and Fresnel, and emissive where applicable.
- **Agent identity colours** — one per role template.

### 15.3 Distribution

`apps/weft-studio/scripts/sync-tokens.mjs` generates `src/app/tokens.css`,
`src/styles/tokens.css`, `src/lib/theme-names.generated.ts` and
`src/components/glyph/glyphs.generated.ts` from the token file and the glyph
assets. The generated files carry a "do not edit by hand" header. The Unity
client reads the same token file through `DesignTokenImporter`.

### 15.4 The glyph family

`packages/glyph-assets/assets/manifest.json` declares a 32-unit viewBox, a
1.75 stroke, six families and 53 glyphs, plus the `emblem` and `monogram`
brand marks:

| Family | Count | Glyphs |
| --- | --- | --- |
| `agents` | 8 | research, analysis, verification, planning, monitoring, security, extraction, synthesis |
| `workflow` | 10 | trigger, branch, merge, sequence, parallel, retry, delay, transform, condition, termination |
| `systems` | 9 | model, memory, context, tool, connector, database, api, file, webhook |
| `governance` | 8 | approval, permission, lock, restricted, audit, policy, safety_boundary, revocation |
| `states` | 10 | dormant, active, processing, success, warning, failure, paused, cancelled, offline, synchronizing |
| `navigation` | 8 | foundry, loom, theatre, replay, arena, guard, library, settings |

The geometry is original: `packages/glyph-assets/scripts/generate-glyphs.mjs`
builds every glyph from a small set of primitives — line, polygon, circle,
arc, path — and a regular-polygon helper, on a 32-unit viewBox with round
caps and joins. `scripts/check-glyphs.mjs` regenerates into a temporary
directory and compares every file, so the family cannot drift.

### 15.5 The Unity client

The spatial client mirrors the vocabulary in C# because it cannot import the
packages at build time:

| Type | File | Mirrors |
| --- | --- | --- |
| `ExecutionLevel`, `RunMode`, `RiskClassification`, `WeftRunState` | `Core/DomainEnums.cs` | `EXECUTION_LEVELS`, `RUN_MODES`, `RISK_CLASSIFICATIONS`, `RUN_STATES` |
| `AgentVisualState` | `Domain/VisualStateMapper.cs` | `AGENT_VISUAL_STATES` |
| `VisualStateMapper` | `Domain/VisualStateMapper.cs` | `VISUAL_BINDINGS` |
| `EventEnvelopeDto`, `ClientFrames`, `ServerFrameDto` | `Data/Dto/EventDtos.cs` | `eventEnvelopeSchema`, `clientFrameSchema`, `serverFrameSchema` |
| `GraphValidation` | `Domain/GraphValidation.cs` | `VALIDATION_CODES` |
| `DesignTokens`, `MaterialLibrary` | `Materials/` | `tokens.json` |

The seven boot stages and their reporting contract are in
`Core/WeftApp.cs`; see [Interaction guide](../spatial-ux/interaction-guide.md).

### 15.6 What is not verified

The Unity client has never been compiled. `apps/weft-spatial/README.md` says
so directly: *"This project was authored in an environment without Unity
installed. Nothing here has been compiled, executed, or rendered."* The
`Packages/manifest.json` keeps the PICO SDK under `weftPendingDependencies`
with the comment `RELEASE-TO-CONFIRM`, so Unity's resolver never sees an
unresolvable package — but it also means the SDK is not installed.

---

## 16. Verification status

**What was done.** Every statement above was written by reading the source
files it names. Every endpoint named appears in `ENDPOINTS`. Every error code
named appears in `ERROR_CODES`. Every enum value named appears in the
corresponding canonical tuple. Every identifier prefix used is a member of
`ID_PREFIXES`.

**What was not done.** No module was executed. Specifically:

| Module | Executed? | Note |
| --- | --- | --- |
| 1 Tenancy and identity | No | The guard, tenant resolution and OIDC client were read. No sign-in was performed; no token was minted or verified. |
| 2 Mission Desk | No | The schemas, the deterministic planner and the planner were read. No plan was produced. |
| 3 Agent Registry | No | The schemas and domain types were read. The defaults are asserted by an existing test whose result was not determined here. |
| 4 Workflow Graph | No | The graph model, the Studio validator and the Unity validator were read. No graph was validated at runtime. |
| 5 Connectors and tools | No | The registry pipeline was read. No tool was invoked. |
| 6 Context and memory | No | The retriever was read. No retrieval was performed. |
| 7 Execution and run control | No | The loop, the tool loop, the budget and the output validation were read. No run was started. |
| 8 Governance and policy | No | The policy engine and the default policy file were read. The policy tests exist in `services/agent-runtime/tests/test_security.py`; their result was not determined here. |
| 9 Approvals | No | The fingerprint construction and the decision schema were read. No approval was created or decided. |
| 10 Traces and replay | No | The trace and replay shapes and the client's sequence guard were read. No replay was performed. |
| 11 Evaluation | No | The scenarios, the engine and the comparison were read. No suite was run. |
| 12 Usage and cost | No | The pricing configuration and the cost computation were read. No cost was computed. |
| 13 Collaboration | No | The shapes and the conflict detection were read. No session was opened. |
| 14 Audit | No | The controller, service, repository and redaction were read. No audit event was written. |
| 15 Design system and spatial client | No | The tokens, the glyph generator and the C# mirrors were read. The Unity project has never been compiled. |

**Also absent from this repository.** `services/workflow-engine/` currently
contains a `package.json`, two TypeScript configurations and two
module-resolution scripts. It has no `src/` directory and no tests. The
`@temporalio/*` dependencies it declares are not exercised by any code in the
repository. No module in this document therefore claims a Temporal behaviour;
the orchestration described in
[Sequence diagrams](../architecture/sequence-diagrams.md) is the intended
shape, and its Temporal realization is not implemented.

**Authoritative check.** `node scripts/verify.mjs` and `pytest` in
`services/agent-runtime`. See [QA manual](../testing/qa-manual.md).
