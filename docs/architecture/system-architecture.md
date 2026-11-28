# WEFT System Architecture

---

## 1. The shape of the system

WEFT is a monorepo of six shared contract packages, five runtime services and
two clients. The contract packages are the spine: everything else agrees with
them, and several components cannot even be built without them.

```
┌───────────────────────────────────────────────────────────────────────────┐
│                            CLIENTS                                      │
│                                                                           │
│  ┌──────────────────────────────┐      ┌──────────────────────────────┐  │
│  │  WEFT SPATIAL                │      │  WEFT STUDIO                 │  │
│  │  Unity 6 + PICO OS 6         │      │  Next.js 15                  │  │
│  │                              │      │                              │  │
│  │  THE LOOM    (authoring)    │      │  Mission Desk                │  │
│  │  THE FOUNDRY (agents)        │      │  Agent Registry              │  │
│  │  THE THEATRE (execution)     │      │  Workflow Editor             │  │
│  │  THE REPLAY   (history)      │      │  WEFT GUARD                  │  │
│  │  THE ARENA    (evaluation)   │      │  Run Theatre & Traces        │  │
│  │  WEFT GUARD   (governance)   │      │  Evaluation Arena            │  │
│  │                              │      │                              │  │
│  │  reads tokens.json + glyphs  │      │  reads tokens.json + glyphs  │  │
│  └──────────────┬───────────────┘      └──────────────┬───────────────┘  │
└─────────────────┼──────────────────────────────────────┼─────────────────┘
                  │  REST /api/v1   +   WS /api/v1/stream│
┌─────────────────┼──────────────────────────────────────┼─────────────────┐
│                 ▼                                      ▼                 │
│         ┌───────────────────────────────────────────────────┐            │
│         │              REALTIME GATEWAY                    │            │
│         │  WS /api/v1/stream · fan-out · resume            │            │
│         └───────────────────────┬───────────────────────────┘            │
│                                 │                                        │
│┌────────────────────────────────▼─────────────────────────────────────┐  │
││                         CORE API  (NestJS)                            │  │
││                                                                       │  │
││  auth.guard → tenant.guard → rate-limit.guard → zod pipe → controller │  │
││  correlation middleware · idempotency interceptor · exception filter  │  │
││                                                                       │  │
││  modules: organizations · workspaces · audit                          │  │
││  repositories: TenantStore (memory | postgres, RLS beneath)           │  │
│└───────┬───────────────────────────────────────────────┬───────────────┘  │
│        │                                               │                  │
│        │ start/control runs                            │ tool calls       │
│┌───────▼─────────────────────┐          ┌──────────────▼───────────────┐  │
││      WORKFLOW ENGINE        │          │      AGENT RUNTIME          │  │
││      (Temporal)             │          │      (Python / FastAPI)      │  │
││                            │          │                             │  │
││  durable orchestration      │◄────────►│  planner · tool registry    │  │
││  event emission             │  events  │  policy engine · execution  │  │
│└──────────────┬─────────────┘          │  retrieval · evaluation     │  │
│               │                        └──────────┬──────────────────┘  │
└───────────────┼───────────────────────────────────┼─────────────────────┘
                │                                   │
┌───────────────▼───────────────────────────────────▼─────────────────────┐
│                            DATA PLANE                                  │
│                                                                       │
│  PostgreSQL 16 + pgvector   ·   Redis 7   ·   MinIO (object storage)  │
│  Temporal server             ·   Prometheus / Grafana / Loki / Tempo   │
└───────────────────────────────────────────────────────────────────────┘
```

---

## 2. Component responsibilities

### 2.1 The contract packages (`packages/`)

These are the only place a new vocabulary may be introduced. Every other
component imports them, mirrors them, or is generated from them.

| Package | Responsibility | Consumers |
| --- | --- | --- |
| `@weft/shared-types` | Identifiers, enums, domain types, the workflow graph model, `computeTopology` | All services and both clients |
| `@weft/validation-schemas` | Zod schemas for every API boundary | Core API, agent runtime, Studio |
| `@weft/event-protocol` | The event envelope, the WebSocket frames, the sequence rules, `VISUAL_BINDINGS` | Core API, gateway, spatial client |
| `@weft/api-contracts` | The endpoint table and the generated `openapi.json` | Core API, Studio |
| `@weft/design-tokens` | The three themes, the type scale, motion, materials | Studio, spatial client |
| `@weft/glyph-assets` | The original glyph family and the brand marks | Studio, spatial client |

### 2.2 Core API (`services/core-api`)

The authoritative control plane. It owns tenancy, identity, the REST contract
and the record of what happened.

| Layer | Files | Responsibility |
| --- | --- | --- |
| Guards | `common/auth.guard.ts`, `common/tenant.guard.ts`, `common/rate-limit.guard.ts` | Who is calling, for which organization, at what rate |
| Middleware | `common/correlation.middleware.ts` | Mint or propagate the correlation id; echo it on the response |
| Interceptors | `common/idempotency.interceptor.ts` | Replay the first response of an idempotent write rather than repeating it |
| Pipes | `common/validation.ts` | Parse every body against a schema from `@weft/validation-schemas` |
| Filters | `common/weft-exception.filter.ts` | Convert any throw into the canonical failure envelope, redacted |
| Errors | `common/weft-error.ts` | The single typed server error; the code → HTTP status table |
| Repositories | `repositories/store.ts`, `postgres.store.ts`, `base.ts`, `schema-map.ts` | Tenant-scoped persistence; the only place tenancy is applied |
| Modules | `modules/organizations/`, `modules/workspaces/`, `modules/audit/`, `modules/auth/` | The domain surface |

**The current module set is partial.** `organizations`, `workspaces` and
`audit` are implemented as controller/service/repository/module quadruples.
`auth` currently holds `oidc.client.ts` and `auth.repository.ts` but no
controller. The other thirteen contract groups have no module implementation
in this repository. The endpoint table is the contract; the module
implementations are the work that remains.

### 2.3 Agent runtime (`services/agent-runtime`)

The only component that runs a model. It owns planning, tool execution,
policy enforcement, context retrieval and evaluation.

| Package | Responsibility |
| --- | --- |
| `planning/` | Mission → workflow proposal. `deterministic.py` is the offline heuristic; `mission_planner.py` validates and orders the graph. |
| `tools/` | The typed registry, the eight-gate invocation pipeline, and the six built-in tools. |
| `security/` | The policy engine, the injection scanner and sanitizer, the redaction pass. |
| `execution/` | The agent loop, the tool loop, the budget, the output validation. |
| `context/` | Chunking and BM25 retrieval with a hard tenant filter. |
| `providers/` | The provider registry, the simulation adapter, the OpenAI-compatible and Anthropic-style adapters, pricing. |
| `evaluation/` | The scenario transforms, the scoring engine, the comparison table. |
| `telemetry/` | Metrics and span collection. |
| `config/` | `providers.yaml`, `tools.yaml`, `models.json`, `policies/default.yaml`. |

The HTTP surface (`main.py`) is small and explicit: `/health`, `/metrics`,
`/v1/models`, `/v1/plan`, `/v1/agents/{agent_id}/run`, `/v1/tools/invoke`,
`/v1/evaluate`, `/v1/context/retrieve`, `/v1/providers/test`.

### 2.4 Workflow engine (`services/workflow-engine`)

Intended to hold the Temporal workflows and activities that drive a run
durably.

**This repository does not contain that implementation yet.** The directory
holds a `package.json` declaring `@temporalio/client`, `@temporalio/worker`
and `@temporalio/workflow`, two TypeScript configurations and two
module-resolution scripts (`scripts/register.mjs`, `scripts/resolver.mjs`)
that map the `@weft/*` package specifiers onto their TypeScript sources for
local test runs. There is no `src/` directory and no test directory.

Everything this document says about orchestration is therefore a **design**,
not a description of running code. The sequence diagrams in
[sequence-diagrams.md](sequence-diagrams.md) mark each step by whether it is
implemented.

### 2.5 Realtime gateway (`services/realtime-gateway`)

Intended to fan the event stream out to connected clients over
`WS /api/v1/stream`, supporting `subscribe`, `ack` and resume.

**This repository does not contain that service.** It is referenced by
`infrastructure/docker/docker-compose.yml` and by the `packages/api-contracts`
WebSocket path constant, but no source exists.

The client side of the protocol *is* implemented, in
`apps/weft-spatial/Assets/Scripts/Data/EventStreamClient.cs` and
`EventDtos.cs`, against the frame schemas in
`packages/event-protocol/src/index.ts`.

### 2.6 The spatial client (`apps/weft-spatial`)

Unity 6 with a PICO OS 6 target. It renders only what an event envelope
binds.

| Folder | Responsibility |
| --- | --- |
| `Core/` | `WeftApp` (the ten boot stages), `AppState` (the sequence guard), `Config`, `ServiceLocator`, `PicoPlatformAdapter`, `ConnectivityState`, `ObjectPool`, `CoroutineRunner`, `DomainEnums` |
| `Data/` | `ApiClient`, `EventStreamClient`, `DemoEventSource`, `LocalStore`, `Json`, and the DTO mirrors |
| `Domain/` | `VisualStateMapper` (the `VISUAL_BINDINGS` mirror), `GraphValidation`, `GraphModel` |
| `Spatial/` | `EnvironmentRouter`, `Loom/`, `Theatre/`, `Layout/`, `Interaction/` |
| `Animation/` | `MotionProfile`, `MicroAnimations`, `MacroTransitions`, `TransitionController` |
| `Materials/` | `DesignTokens`, `DesignTokenImporter`, `MaterialLibrary` |
| `UI/` | Panels, text, glyphs, tables, status pills, dialogs, the boot sequence |
| `Audio/` | `WeftAudioBank`, `SpatialAudio`, `Haptics` |

### 2.7 WEFT Studio (`apps/weft-studio`)

Next.js 15. The operational console.

| Folder | Responsibility |
| --- | --- |
| `src/lib/api/` | `routes.ts` (contract-derived URL builder), `client.ts` (the HTTP client), `queries.ts` (TanStack Query hooks), `domain.ts` (client-side mirrors of the contract's response shapes) |
| `src/lib/sync/` | `revision.ts` (the optimistic-concurrency state machine), `unsaved-changes.tsx` (the navigation guard) |
| `src/lib/` | `theme.tsx`, `connectivity.ts`, `telemetry.ts`, `format.ts`, `auth/session-context.tsx`, `use-list-controls.ts` |
| `src/demo/` | The fixture router and the demo fixtures, mounted only in demo mode |
| `src/components/` | `ui/`, `shell/`, `missions/`, `graph/`, `glyph/` |

### 2.8 Infrastructure (`infrastructure/`)

| Path | Contents |
| --- | --- |
| `docker/` | `docker-compose.yml` with the `core`, `full` and `observability` profiles; the Node and Python Dockerfiles; the health-check scripts |
| `database/` | `migrate.sh` (lexically ordered, checksum-recorded, transactional migrations), `seed.sql` (the development seed) |
| `temporal/` | The Temporal compose fragment, the namespace setup and the task-queue notes |
| `monitoring/` | Prometheus, Grafana dashboards and datasources, the OTel collector, Loki, Tempo, Alertmanager, the alert rules |
| `secrets/` | The secret-management notes |

---

## 3. Data flow

### 3.1 Command path — starting a run

```
operator ──► Studio ──POST /api/v1/runs──► Core API
                                         │
                                         ├─ AuthGuard    ── who?
                                         ├─ TenantGuard  ── which organization?
                                         ├─ RateLimit    ── how fast?
                                         ├─ Zod pipe     ── is the body valid?
                                         ├─ Idempotency  ── has this already run?
                                         └─ controller ──► repository ──► PostgreSQL
                                                              │
                                                         run record
                                                              │
                          ┌───────────────────────────────────┘
                          ▼
                    workflow engine (Temporal)  ──►  agent runtime
                          │                            │
                          │                            ├─ planner
                          │                            ├─ policy engine
                          │                            ├─ tool registry
                          │                            └─ providers
                          │
                          └── events ──► workflow_events table
                                          │
                                          ▼
                                  realtime gateway ──► WS clients
```

### 3.2 Event path — what the client sees

```
runtime / engine
      │  produces an EventEnvelope
      ▼
workflow_events  (org-scoped, seq per run, monotonic)
      │
      ├─► trace records
      ├─► replay timeline
      └─► realtime gateway
                │
                │  WS /api/v1/stream
                │  client → subscribe { runIds, workspaceIds, lastAcknowledgedSequence }
                │  server → events { events: [...] }
                │  client → ack { runId, sequence }
                ▼
         EventStreamClient
                │  main-thread dispatch
                ▼
         AppState.DispatchBatch  ── the sequence guard
                │  drop duplicates, stop on a gap
                ▼
         VisualStateMapper  ── event type → visual state / filament
                │
        ┌───────┴────────┐
        ▼                ▼
  agent visual     filament renderer
  state change     (control/data/approval/error/retry/result)
```

### 3.3 The tenant wall

Tenancy is enforced in three places, each below the last:

1. **Route.** `TenantGuard` resolves the organization and attaches it to the
   request.
2. **Repository.** `BaseTenantRepository` passes `organizationId` into every
   store call. `MemoryStore` filters on `row.organizationId`;
   `PostgresStore` adds `organization_id = $1` to every statement.
3. **Database.** `PostgresStore.withClient` sets the session variable
   `app.organization_id` on every connection, so PostgreSQL row-level
   security is a second wall beneath the application wall.

A cross-tenant read therefore fails at the repository with `WEFT-PERM-001`
before it can reach a response body.

### 3.4 The evidence path

Evidence is what a claim rests on. It is created by the platform, never by
the model.

```
tool call succeeds
      │
      ├─► Evidence { kind: 'tool_output', source: toolId, contentHash, snippet }
      │
retrieval returns a chunk
      │
      ├─► Evidence { kind: 'context_chunk', source: documentId, contentHash }
      │
      ▼
the evidence manifest given to the model lists exactly these ids
      │
      ▼
the model's output cites ids
      │
      ▼
validate_structured_output rejects any id not in the manifest
```

---

## 4. Deployment topology

### 4.1 Local development stack

`infrastructure/docker/docker-compose.yml` defines three profiles.

| Profile | Services |
| --- | --- |
| *(none)* | `postgres`, `redis` |
| `core` | The above plus `core-api` |
| `full` | The above plus `temporal`, `temporal-ui`, `minio`, `agent-runtime`, `workflow-engine`, `realtime-gateway`, `connector-runtime`, `evaluation-service`, `weft-studio` |
| `observability` | `postgres`, `redis`, `otel-collector`, `prometheus`, `alertmanager`, `grafana`, `loki`, `tempo` |

Service ports and their health checks:

| Service | Port | Health check |
| --- | --- | --- |
| `postgres` | 5432 | `pg_isready` |
| `redis` | 6379 | `redis-cli ping` |
| `temporal` | 7233 | `temporal operator cluster health` |
| `temporal-ui` | 8233 | `wget` the root |
| `minio` | 9000 / 9001 | `/minio/health/live` |
| `core-api` | 4000 | `node /usr/local/bin/weft-healthcheck.mjs` |
| `agent-runtime` | 8000 | `python /usr/local/bin/weft-healthcheck.py` |
| `workflow-engine` | 4002 | disabled — the worker has no HTTP surface |
| `realtime-gateway` | 4001 | node health check |
| `connector-runtime` | 4003 | node health check |
| `evaluation-service` | 4004 | python health check |
| `weft-studio` | 3000 | node health check |
| `otel-collector` | 4317 / 4318 | — |
| `prometheus` | 9090 | `/-/ready` |
| `alertmanager` | 9093 | — |
| `grafana` | 3001 | `/api/health` |
| `loki` | 3100 | — |
| `tempo` | 3200 | — |

Three networks separate the traffic: `weft-edge`, `weft-data` and
`weft-observability`.

### 4.2 The data drivers

The Core API selects its store with `DATA_DRIVER`:

| Driver | Selected when | Behaviour |
| --- | --- | --- |
| `memory` | default, or anything but `postgres` | An in-process map. Fully functional; the API boots and the tests run with no database. |
| `postgres` | `DATA_DRIVER=postgres` | Parameterised SQL against the migrated schema, with the `app.organization_id` session variable set per query. |

The interface is the same either way, so a module cannot tell which is in use
— and a test can never accidentally depend on a real database.

### 4.3 Configuration

| Variable | Service | Meaning |
| --- | --- | --- |
| `DATA_DRIVER` | core-api | `memory` (default) or `postgres` |
| `DATABASE_URL` | core-api | PostgreSQL connection string |
| `WEFT_JWT_SECRET` | core-api | Access-token signing secret. **Required** when `DATA_DRIVER=postgres`. |
| `WEFT_ACCESS_TOKEN_TTL_SECONDS` | core-api | Access-token TTL, default 900 |
| `WEFT_OIDC_ISSUER` / `_CLIENT_ID` / `_CLIENT_SECRET` | core-api | Real OIDC; unset means the development client |
| `WEFT_RATE_LIMIT_RPM` | core-api | Requests per minute per principal, default 300 |
| `WEFT_REDIS_URL` | core-api | Enables the Redis-backed rate limiter; unset means the in-process window |
| `WEFT_PG_POOL_MAX` | core-api | Pool size, default 10 |
| `WEFT_LOG_LEVEL` | core-api | Log level |
| `WEFT_HOST` / `WEFT_PORT` / `WEFT_LOG_LEVEL` | agent-runtime | Bind address, default `127.0.0.1:8900` |
| `WEFT_CONFIG_DIR` / `WEFT_FIXTURES_DIR` | agent-runtime | Configuration and fixture roots |
| `WEFT_PLANNER_MODE` | agent-runtime | `deterministic` (default) or `model` |
| `WEFT_PLANNER_PROVIDER` / `WEFT_PLANNER_MODEL` | agent-runtime | The provider and model used when the planner mode is `model` |
| `WEFT_MAX_AGENT_ITERATIONS` | agent-runtime | Default iteration limit, default 6 |
| `WEFT_API_BASE_URL` / `WEFT_WS_URL` | spatial client | Backend addresses; the stream URL is derived from the base |
| `WEFT_ORGANIZATION_ID` | spatial client | The organization the client acts for |
| `WEFT_DEMO_MODE` | spatial client | Offline demo mode; the UI shows a SIMULATION badge |
| `WEFT_DEV_AUTH_TOKEN` | spatial client | Development bearer token. Never persisted. |
| `WEFT_CONNECT_TIMEOUT_S` | spatial client | HTTP timeout, default 10 |
| `NEXT_PUBLIC_WEFT_API_BASE` | Studio | The API base URL |
| `NEXT_PUBLIC_WEFT_DEMO_MODE` | Studio | `true` serves the fixtures and labels them |
| `NEXT_PUBLIC_TELEMETRY_DSN` | Studio | Enables the optional error sink |

---

## 5. Cross-cutting concerns

### 5.1 Correlation

Every request carries a correlation id. `correlationMiddleware` accepts an
incoming `x-correlation-id` only when it matches the WEFT id pattern,
otherwise mints a `req_`-prefixed ULID. The id is echoed on the response and
travels with every event the request produces. It is the join key between a
client error, a server log line and an audit entry — and it is why client
telemetry can forward an error summary without shipping any payload.

### 5.2 Errors

One error type, one envelope. `WeftException` carries a code from
`ERROR_CODES`, a severity, a retryable flag and an optional recovery hint.
`HTTP_STATUS_BY_CODE` maps each code to its status. The global exception
filter converts anything else into the same shape, redacting as it goes.

### 5.3 Idempotency

`@Idempotent()` marks a handler. The interceptor derives a key from the
`idempotency-key` header, or from a body `idempotencyKey` of at least eight
characters, and stores the first response under
`organizationId + route + key`. A retry replays that stored response
verbatim. The Studio never retries a non-idempotent write automatically.

### 5.4 Redaction

Two independent implementations, because the two services have different
runtimes:

| Service | Implementation | Covers |
| --- | --- | --- |
| core-api | `redactSecrets` (`common/logger.ts`) + pino path redaction | Key-name matching, `Bearer ` strings, depth limit 8 |
| agent-runtime | `redact_text` / `redact_mapping` (`security/redaction.py`) | API keys, GitHub tokens, Slack tokens, AWS keys, bearer tokens, credential assignments, PEM private keys, email addresses, Luhn-valid card numbers, sensitive key names at any depth |

The runtime's card redaction is deliberately precise: it only redacts a
13–19 digit number that passes the Luhn check, so ordinary long identifiers
survive.

### 5.5 Prompt-injection defence

Three layers, in order:

1. **Detection.** `scan_injection` matches ten labelled patterns —
   `ignore_instructions`, `disregard_directive`, `identity_override`,
   `prompt_extraction`, `authority_claim`, `mode_override`,
   `instruction_continuation`, `exfiltration_verb`, `fence_escape`,
   `tool_directive`.
2. **Sanitization.** `sanitize_untrusted` strips invisible and control
   characters, neutralizes fake fence openings, and neutralizes backtick runs
   so the content cannot escape its own fence.
3. **Fencing.** Every piece of untrusted content — retrieved chunk or tool
   output — is wrapped in `<untrusted source="…">…</untrusted>` with the
   provenance attached, and the system prompt states the safety contract
   explicitly.

---

## 6. Known gaps in this repository

Stated plainly, because a reader of this document will otherwise assume more
than exists.

| Component | State in this repository |
| --- | --- |
| `packages/*` | Complete. Six packages, four with test suites. |
| `services/core-api` | Partial. Guards, middleware, interceptors, filters, errors, repositories and the `organizations`, `workspaces` and `audit` modules exist. There is **no `main.ts` and no `app.module.ts`**, so the service cannot be booted as it stands. |
| `services/agent-runtime` | Substantially complete. The full pipeline, eight HTTP routes, six tools, nine evaluation scenarios and eight test modules exist. |
| `services/workflow-engine` | **Empty of implementation.** `package.json`, two tsconfigs, two resolution scripts. No `src/`. |
| `services/realtime-gateway` | **Absent.** Referenced by the compose file and the contract. |
| `services/connector-runtime` | **Absent.** Referenced by the compose file. |
| `services/evaluation-service` | **Absent.** Referenced by the compose file; the evaluation engine currently lives inside the agent runtime. |
| `services/core-api/migrations/` | **Absent.** `infrastructure/database/migrate.sh` expects it and exits with a clear message when it is absent. |
| `apps/weft-studio` | Partial. The library layer, the component library, the demo fixtures and a handful of routes exist. The `AppShell` nav references routes (`/runs`, `/traces`, `/agents`, `/workflows`, `/connectors`, `/context`, `/evaluations`, `/guard`, `/approvals`, `/usage`, `/marketplace`, `/collaboration`, `/notifications`, `/settings/preferences`) whose pages are not all present. |
| `apps/weft-spatial` | **Never compiled.** No `Assets/Scenes`, no `Assets/StreamingAssets`, no `Assets/Art`, no `Assets/Scripts/Editor`, no tests. The PICO SDK is `RELEASE-TO-CONFIRM`. |
| `infrastructure/database/seed.sql` | Written, never executed. |
| `.github/workflows/ci.yml` | Written; the Unity job is structure-only by design. |

---

## 7. Verification status

**What was done.** This document was written by reading the source files it
names. The component diagram reflects the directories that exist. The
port and health-check table was read from
`infrastructure/docker/docker-compose.yml`. The configuration table was
assembled from the environment variables actually read in the source.

**What was not done.**

- No service was started. `core-api` cannot be started: there is no
  `main.ts` or `app.module.ts`.
- No container was built and no compose profile was brought up.
- The Python runtime was not executed. Its tests exist
  (`services/agent-runtime/tests/`, eight modules) but their result was not
  determined here.
- The Unity project was never opened, compiled or rendered.
- The gateway, connector runtime, evaluation service and workflow engine
  have no implementation to execute.
- No PostgreSQL instance was started; no migration or seed was applied.

**Authoritative check.** `node scripts/verify.mjs` runs the local sweep:
typecheck, tests, OpenAPI drift, glyph drift, edge-matrix drift, YAML syntax,
Unity structure and, if a stack is listening, a live probe. See
[QA manual](../testing/qa-manual.md).
