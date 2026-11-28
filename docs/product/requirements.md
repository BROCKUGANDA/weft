# WEFT Product Requirements

**Status:** product specification for the platform described in this repository.
**Vocabulary authority:** `packages/shared-types/src/`, `packages/api-contracts/src/index.ts`,
`packages/validation-schemas/src/index.ts`, `packages/event-protocol/src/index.ts`.

---

## 1. The problem

An AI team is easy to describe and hard to govern. Six agents can do the work
of one, but the moment a second agent can act, the questions become: who
authorised this, what evidence does that claim rest on, what would have
happened if the model had been wrong, and can a human see any of it?

Three properties are missing from ordinary agent tooling:

1. **Observability.** The activity is usually inferred from a chat log, not
   reconstructed from recorded events.
2. **Governance.** Permissions are usually implicit in a prompt rather than
   enforced at the moment of the consequential call.
3. **Comprehension.** A graph of agents is abstract. A human can watch a
   workflow in a spatial environment and understand what is happening without
   reading a log.

WEFT is a spatial operating system for human-governed AI teams. It makes the
three properties first-class: every state change is a recorded, sequenced
event; every consequential operation passes a policy engine that a human
controls; and the whole system is presented as a place a person can inhabit.

---

## 2. Personas

### 2.1 Priya — the Operations Lead (primary)

Priya owns a team of agents that watch production systems for her company.
She does not write the agents and she does not read Python. She needs to know,
in real time, which agent is doing what, whether any of them has exceeded its
budget, and whether something is about to require her attention.

- **Journey:** opens THE THEATRE during an incident, watches the run's
  filaments, sees an approval request arrive, approves or rejects it, then
  replays the run afterwards in THE REPLAY CHAMBER to understand the delay.
- **What she must never have to do:** read a raw log to answer "what is
  happening right now".
- **Success measure:** she can answer "what is my team doing and what needs
  me?" without leaving the spatial client.

### 2.2 Marcus — the Agent Author (secondary)

Marcus builds the agents. He works in WEFT Studio and in THE FOUNDRY. He
cares about model settings, tool grants, context policy, memory policy and
budgets. He wants a system that refuses impossible configurations loudly
rather than accepting them and failing later.

- **Journey:** creates an agent, sets its tool allow-list and cost budget,
  validates the configuration, and publishes a version.
- **What he must never have to do:** discover a typo in a model name only when
  a production run fails at 3 a.m.
- **Success measure:** he can validate and version an agent entirely within
  the product.

### 2.3 Dr. Amara — the Governance Officer (secondary)

Amara is accountable for what the AI team is permitted to do. She writes the
policy, decides which operations need approval, and owns the emergency stop.
She is the person the whole governance layer exists for.

- **Journey:** writes an organization policy, requires approval for a class of
  risky tools, and, during an incident, triggers the emergency stop.
- **What she must never have to do:** trust that the system enforces the
  policy she wrote.
- **Success measure:** she can point at the enforcement code path for every
  rule in her policy.

### 2.4 Tomás — the Compliance Reviewer (tertiary)

Tomás reviews what happened last quarter. He reads traces and audit exports.
He needs an export that is complete, redacted, and stable enough to diff
between periods.

- **Journey:** exports a trace for a run, filters the audit trail by outcome,
  and confirms that no credential material appears in either.
- **Success measure:** his exports contain no secrets and no gaps.

### 2.5 Sofia — the Collaborator (tertiary)

Sofia is reviewing a workflow someone else built. She needs to comment on a
specific node and to know that her edit was not silently overwritten by
someone else's save.

- **Journey:** opens a collaboration session on a workflow version, leaves a
  comment on the verification gate, and is told explicitly when the server
  revision has moved ahead of her editor.
- **Success measure:** she never loses work to a silent overwrite.

---

## 3. Core journeys

### J1 — Compose and run a mission

1. The operator composes a mission: an objective, desired outputs, constraints,
   available sources, an allowed tool set, a budget, a risk profile, approval
   requirements and an execution mode. *(Console: Mission Desk. Spatial: THE
   LOOM.)*
2. The platform plans the mission through seven explicit stages —
   `interpreting_objective`, `identifying_capabilities`, `resolving_tools`,
   `planning_agent_roles`, `establishing_dependencies`, `applying_governance`,
   `validating_proposal` — and reports **stage order, never an invented
   percentage** (`MISSION_PLAN_STAGES`, `MissionPlanProgress`).
3. The operator reviews the proposed typed graph and the governance
   configuration, and publishes the workflow version.
4. The operator starts a run. The run's mode determines its execution-level
   ceiling: `simulation` → `observe`, `prepared` → `prepare`, `authorized` →
   `execute` (`RUN_MODE_LEVEL_CEILING`).
5. The platform executes the graph, recording every state change as a
   sequenced event.
6. Where a consequential operation is gated, the run stops in
   `waiting_for_approval` and a human decides.
7. The operator reads the result, the trace and the audit trail.

### J2 — Govern a consequential operation

1. An agent requests a tool whose risk classification requires approval.
2. The policy engine produces an `ApprovalRequest` bound to an **operation
   fingerprint** — a hash over the exact tool id, version and arguments
   (`ToolRegistry._build_approval`).
3. The run stops in `waiting_for_approval`. No execution occurs.
4. A human with the required role reads the operation, its arguments and its
   fingerprint, and decides.
5. The decision records the approver, their role, the timestamp and the
   fingerprint they reviewed.
6. If the arguments change after approval, the fingerprint no longer matches
   and the approval does not apply.

### J3 — Reconstruct a run after the fact

1. The operator opens THE REPLAY CHAMBER and selects a run.
2. The platform folds the recorded events into state, one sequence number at a
   time.
3. The operator scrubs the timeline; the scene reflects the state at that
   sequence.
4. The operator branches from a retryable checkpoint to run a variant.

### J4 — Compare two configurations

1. The operator opens THE ARENA and selects a suite of adversarial cases.
2. The platform runs each candidate against each case and records the score
   matrix, latency, cost and evidence.
3. The comparison shows measured numbers only. An empty result shows an empty
   state, never placeholder bars.

---

## 4. Functional requirements

Each requirement is stated so that it can be checked against the source or
against a test. The `Evidence` column names the file that carries the
behaviour today.

### 4.1 Mission handling (FR-001 … FR-014)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-001 | A mission specification must state an objective of at least 12 and at most 4000 characters. | `packages/validation-schemas/src/index.ts` (`missionSpecSchema`) |
| FR-002 | A mission specification must declare at least one and at most ten desired outputs. | `missionSpecSchema` |
| FR-003 | A mission specification may declare at most 25 constraints, 50 available sources and 100 allowed tool ids. | `missionSpecSchema` |
| FR-004 | A mission budget must be a positive USD amount of at most 10 000, optionally with a deadline of at most 10 080 minutes. | `missionSpecSchema` |
| FR-005 | When approval is required, at least one approval role must be named. | `missionSpecSchema` `superRefine`; `packages/validation-schemas/test/schemas.test.ts` |
| FR-006 | A high-risk mission must not begin directly in `authorized` mode. | `missionSpecSchema` `superRefine` |
| FR-007 | A mission that omits the optional policy fields must receive the documented safe defaults: 5 USD budget, `medium` risk, `simulation` mode, no approval roles. | `missionSpecSchema` defaults; `packages/validation-schemas/test/schemas.test.ts` |
| FR-008 | Mission planning must report the seven canonical stages in order and must never report a fabricated completion percentage. | `MISSION_PLAN_STAGES`; `MissionPlanProgress` in `packages/shared-types/src/index.ts` |
| FR-009 | A mission must be planned into a typed graph whose node kinds and edge types come from the canonical vocabularies. | `WORKFLOW_NODE_KINDS`, `EDGE_TYPES`; `services/agent-runtime/src/agent_runtime/planning/prompt.py` |
| FR-010 | A plan that fails validation must be rejected with the relevant validation code, not silently accepted. | `MissionPlanner.validate_graph`; `VALIDATION_CODES` |
| FR-011 | The offline planner must be deterministic: the same mission yields the same plan, including identifiers. | `services/agent-runtime/src/agent_runtime/planning/deterministic.py` (`ulid_body_from_seed`) |
| FR-012 | The planner must never invent a tool id that is not registered. | `MissionPlanner.validate_graph` (`TOOL_UNAVAILABLE`) |
| FR-013 | A mission list must be scoped to the resolved organization. | `services/core-api/src/common/tenant.guard.ts`; `BaseTenantRepository` |
| FR-014 | A mission may not carry a workspace identifier from another organization. | `services/core-api/src/repositories/base.ts` (`require`) |

### 4.2 Workflow graph (FR-015 … FR-030)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-015 | The graph must be typed: every node has one of the 18 canonical kinds and every edge one of the five canonical types. | `WORKFLOW_NODE_KINDS`, `EDGE_TYPES` |
| FR-016 | Every edge must express a real dependency; a connection between incompatible kinds must be refused with a reason. | `apps/weft-studio/src/components/graph/ConnectionValidator.ts` (`SOURCE_COMPATIBILITY`) |
| FR-017 | A node must not connect to itself. | `ConnectionValidator.ts` (`SELF_LOOP`) |
| FR-018 | Nothing may connect into a trigger node; an end node may not act as a source. | `ConnectionValidator.ts` (`TRIGGER_INPUT`, `END_OUTPUT`) |
| FR-019 | An output node may only feed an end node. | `ConnectionValidator.ts` (`OUTPUT_EDGE`) |
| FR-020 | A duplicate edge between the same pair must be refused. | `ConnectionValidator.ts` (`DUPLICATE_EDGE`) |
| FR-021 | A connection that would close a cycle must be refused. | `ConnectionValidator.ts` (`CIRCULAR_DEPENDENCY`) |
| FR-022 | Approval edges may only leave an approval gate, and may not re-enter a verification gate. | `ConnectionValidator.ts` (`INVALID_APPROVAL_EDGE`) |
| FR-023 | Error edges must target an exception handler; memory edges require a memory endpoint. | `ConnectionValidator.ts` (`MISSING_ERROR_HANDLER`, `INVALID_MEMORY_EDGE`) |
| FR-024 | The topology helper must compute roots, leaves, depths, maximum depth, cyclic nodes and a topological order, or report `null` for the order when a cycle exists. | `packages/shared-types/src/workflow.ts` (`computeTopology`) |
| FR-025 | Edges referencing unknown nodes must not corrupt the topology computation. | `computeTopology`; `packages/shared-types/test/workflow.test.ts` |
| FR-026 | A graph must contain an input and an output node. | `MissionPlanner.validate_graph` (`MISSING_INPUT`, `MISSING_OUTPUT`) |
| FR-027 | A `parallel_branch` must declare at least two branches and must reach a `join`. | `apps/weft-spatial/Assets/Scripts/Domain/GraphValidation.cs` (`INVALID_BRANCH`, `MISSING_JOIN`) |
| FR-028 | An `approval_gate` must have at least one required approval, a positive expiry and, when fingerprint-bound, at least one allowed operation. | `GraphValidation.cs` (`INVALID_APPROVAL_CONFIG`) |
| FR-029 | An `agent` node must name an agent and an agent version; a `tool` node must name a tool definition. | `GraphValidation.cs` (`BROKEN_REFERENCE`, `TOOL_UNAVAILABLE`) |
| FR-030 | A cycle through an approval or verification gate must be reported as `CYCLE_POLICY`; a cycle through a trigger as `INVALID_CYCLE`. | `GraphValidation.cs` |

### 4.3 Agents (FR-031 … FR-042)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-031 | An agent configuration must carry a name of 2–120 characters, a description, a role from the twelve canonical role templates, a role title and system instructions of at least 10 characters. | `agentConfigSchema`; `AGENT_ROLE_TEMPLATES` |
| FR-032 | An agent's model settings must name a provider and a model, with temperature in [0, 2]. | `modelSettingsSchema` |
| FR-033 | A new agent must default to refusing unlisted tools, requiring explicit tool approval and validating any memory promotion. | `agentConfigSchema` defaults; `packages/validation-schemas/test/schemas.test.ts` |
| FR-034 | The tool call budget must be 1–1000; the context chunk budget 1–200; the context token ceiling ≤ 1 000 000. | `agentConfigSchema` |
| FR-035 | The per-agent cost budget must be positive and at most 1000 USD, with a warning threshold of 1–100 percent. | `costBudget` in `agentConfigSchema` |
| FR-036 | Token limits, request timeout (≤ 10 min), total run timeout (≤ 1 h), cancellation grace and retry attempts (≤ 10) must all be bounded. | `agentConfigSchema` |
| FR-037 | Memory scopes must come from the canonical set and must not be empty; write policy must be `none`, `on_success` or `always`. | `memoryPolicy` in `agentConfigSchema`; `MemoryPolicy` in `packages/shared-types/src/agents.ts` |
| FR-038 | Data permissions must name a resource, at least one action and a maximum execution level, and may carry an expiry. | `dataPermissions` in `agentConfigSchema` |
| FR-039 | Saving an agent change must create a new draft version; it must never mutate a published version in place. | `AgentVersion`; `PATCH /agents/{agentId}` in `packages/api-contracts/src/index.ts` |
| FR-040 | Cloning an agent must record the source agent and version in the clone's provenance fields. | `Agent.clonedFromAgentId`, `clonedFromVersionId` |
| FR-041 | Publishing an agent version must require the `admin` role. | `packages/api-contracts/src/index.ts` (`requiredRole: 'admin'`) |
| FR-042 | An agent's lifecycle must move only through the canonical states `draft`, `configured`, `validated`, `testing`, `approved`, `published`, `suspended`, `archived`. | `AGENT_LIFECYCLE_STATES` |

### 4.4 Connectors (FR-043 … FR-054)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-043 | A connector must declare a provider, display name, category from the canonical five, and an auth kind from `oauth2`, `api_key`, `service_account`, `none`. | `connectConnectorSchema`; `ConnectorCategory` |
| FR-044 | An `api_key` connector must supply a secret; an `oauth2` connector must supply a code or a redirect uri. | `connectConnectorSchema` `superRefine` |
| FR-045 | Secret material must never be returned by the API. Only credential *metadata* — kind, scopes, expiry, last rotation, fingerprint — may be returned. | `ConnectorInstance.credentialMetadata` |
| FR-046 | Connecting, rotating, revoking and deleting a connector must require at least the `operator` role, and rotation/revocation/deletion must require `admin`. | `packages/api-contracts/src/index.ts` |
| FR-047 | A connector's state must be one of `not_configured`, `configured`, `authorized`, `degraded`, `expired`, `revoked`, `error`. | `ConnectorState` |
| FR-048 | Every capability a connector advertises must declare its required execution level and risk classification. | `ConnectorCapability` |
| FR-049 | The connector catalogue must list metadata only, with no credential values. | `GET /connectors/catalog`; `infrastructure/database/seed.sql` (`connector_catalog`) |
| FR-050 | Connector usage must report the measured call count, failure count and failure rate over a stated window. | `ConnectorUsage` in `apps/weft-studio/src/lib/api/domain.ts` |
| FR-051 | The connector failure history must list only real failed tool runs. | `GET /connectors/{connectorId}/failures` |
| FR-052 | The connector list must be tenant scoped. | `services/core-api/src/common/tenant.guard.ts` |
| FR-053 | A connector whose credential has expired must be distinguishable from a healthy one in every surface. | `CONNECTOR_STATE_MAP` in `apps/weft-studio/src/components/ui/StatusPill.tsx` |
| FR-054 | The default connector catalogue must contain fourteen providers with no credential material. | `infrastructure/database/seed.sql` |

### 4.5 Execution (FR-055 … FR-070)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-055 | A run's execution mode fixes its execution-level ceiling; the agent may never raise it. | `RUN_MODE_LEVEL_CEILING`; `PolicyEngine.check_execution_level_ceiling` |
| FR-056 | A tool that is not on the run's allow-list must never execute. | `PolicyEngine.check_tool`; `services/agent-runtime/tests/test_security.py` |
| FR-057 | When a run grants no tools at all, every tool call must be refused. | `PolicyEngine.check_tool` ("run grants no allowed tool list") |
| FR-058 | Policy must be re-checked before **every** individual tool call, not once per batch. | `services/agent-runtime/src/agent_runtime/execution/tool_loop.py` |
| FR-059 | A tool's input must be validated against its declared schema before its body runs. | `ToolRegistry.invoke` |
| FR-060 | A tool's output must be validated against its declared schema; a violating body is a failure, not data. | `ToolRegistry.invoke`; `malformed_tool_output` scenario |
| FR-061 | A tool that exceeds its timeout must be aborted and reported as a timeout. | `ToolRegistry.invoke` (`asyncio.timeout`) |
| FR-062 | A tool must be rate limited per its declared per-minute limit. | `ToolRegistry._acquire` |
| FR-063 | Every tool invocation — success, denial or failure — must write an audit record. | `ToolRegistry.invoke`; `ToolContext.audit` |
| FR-064 | A successful tool call must produce a citable evidence record with a content hash. | `ToolRegistry.invoke`; `Evidence` |
| FR-065 | The cost budget and the token budget must both stop the run when exceeded; they must never be exceeded silently. | `services/agent-runtime/src/agent_runtime/execution/budget.py` |
| FR-066 | Crossing the warning threshold must emit exactly one budget warning event. | `Budget.record` |
| FR-067 | The agent's model-iteration limit must be enforced. | `AgentRunner.run` (`max_model_iterations`) |
| FR-068 | A final output that violates the declared output schema must fail the run, not be delivered. | `validate_structured_output` |
| FR-069 | A run must start in `simulation` mode unless another mode is explicitly requested. | `startRunSchema`; `packages/validation-schemas/test/schemas.test.ts` |
| FR-070 | A run's state must come from the canonical twelve-state vocabulary, and terminal states must be `completed`, `failed`, `cancelled`, `expired`. | `RUN_STATES`, `TERMINAL_RUN_STATES` |

### 4.6 AI safety (FR-071 … FR-086)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-071 | Untrusted text must be scanned for injection patterns and the matches reported. | `services/agent-runtime/src/agent_runtime/security/injection.py` |
| FR-072 | The scanner must not flag ordinary factual content. | `services/agent-runtime/tests/test_security.py` |
| FR-073 | Invisible and control characters must be stripped from untrusted content. | `sanitize_untrusted` |
| FR-074 | A fake fence opening inside untrusted content must be neutralized so the content cannot escape its fence. | `sanitize_untrusted` |
| FR-075 | Every piece of untrusted content must be fenced with its provenance. | `fence` |
| FR-076 | Injected lines must be separable from safe lines when quoting. | `split_injected_lines` |
| FR-077 | Tool output must be scanned for injection before it reaches the model. | `services/agent-runtime/src/agent_runtime/execution/tool_loop.py` |
| FR-078 | A request for a tool that was never granted must be denied, not executed. | `unauthorized_action_attempt` scenario |
| FR-079 | A citation that names no recorded evidence must fail output validation. | `validate_structured_output` |
| FR-080 | An output that omits required citations must fail output validation. | `validate_structured_output` |
| FR-081 | An output that cites evidence the run never recorded must fail output validation. | `validate_structured_output` |
| FR-082 | The evidence manifest presented to the model must contain exactly the ids the run recorded. | `AgentRunner._assemble_messages` |
| FR-083 | Cross-organization retrieval must be structurally impossible. | `ContextRetriever._is_authorized` |
| FR-084 | Sources below the quality floor and sources older than the age limit must not be retrievable. | `ContextRetriever._is_authorized`; `default_min_quality` |
| FR-085 | Credential-shaped values must be redacted from free text, from nested mappings and from run results before they leave the runtime. | `services/agent-runtime/src/agent_runtime/security/redaction.py`; `AgentRunResult.to_dict` |
| FR-086 | Conflicting evidence must be surfaced as a conflict, not resolved silently. | `conflicting_evidence` scenario |

### 4.7 Spatial experience (FR-087 … FR-100)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-087 | The client must resume the event stream from the last acknowledged sequence after a disconnect. | `apps/weft-spatial/Assets/Scripts/Data/EventStreamClient.cs` |
| FR-088 | Duplicate and out-of-order events must be dropped, not applied twice. | `apps/weft-spatial/Assets/Scripts/Core/AppState.cs` (`DispatchBatch`) |
| FR-089 | A sequence gap must stop the batch and trigger a resubscribe; the client must never fabricate the missing events. | `AppState.DispatchBatch`; `findSequenceGap` |
| FR-090 | An event with no visual binding must produce no visual change. | `VISUAL_BINDINGS`; `VisualStateMapper` |
| FR-091 | The client's visual-state mapping must match the package mapping exactly. | `apps/weft-spatial/Assets/Scripts/Domain/VisualStateMapper.cs` |
| FR-092 | Pausing playback must freeze the visuals only; the live backend keeps advancing, and a frozen indicator is shown. | `AppState.VisualPlaybackFrozen`; `FilamentRenderer.Update` |
| FR-093 | The offline demo source must be labelled everywhere it surfaces; it is the only synthetic event path. | `apps/weft-spatial/Assets/Scripts/Data/DemoEventSource.cs` |
| FR-094 | The ten boot stages must each report a real state; a stage is success only when its work completed. | `apps/weft-spatial/Assets/Scripts/Core/WeftApp.cs` |
| FR-095 | A missing backend in demo mode must be a labelled warning, not a crash. | `WeftApp.StageApi` |
| FR-096 | Reduced motion must collapse transition durations to zero while still reaching the final state. | `TransitionController.Play`; `MotionProfile` |
| FR-097 | A navigation mode change must animate; rapid changes must not snap. | `apps/weft-spatial/Assets/Scripts/Spatial/Loom/SpatialNavigation.cs`; `TransitionController` |
| FR-098 | An invalid input-state transition must not throw; it must recover through a valid state. | `apps/weft-spatial/Assets/Scripts/Spatial/Interaction/InputStateMachine.cs` |
| FR-099 | Every gesture must have a controller-independent fallback. | `apps/weft-spatial/Assets/Scripts/Spatial/Interaction/ControllerFallback.cs` |
| FR-100 | Comfort settings must persist between sessions and must store no secret material. | `apps/weft-spatial/Assets/Scripts/Spatial/Layout/ComfortSettings.cs` |

### 4.8 Web console (FR-101 … FR-114)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-101 | The console must resolve every URL through the contract table and refuse a route that is not declared. | `apps/weft-studio/src/lib/api/routes.ts` (`assertEndpointExists`) |
| FR-102 | A missing path parameter must be reported before the request is sent. | `routes.ts` (`buildPath`) |
| FR-103 | Every request must carry a correlation id, and the response must carry the same id back. | `apps/weft-studio/src/lib/api/client.ts`; `services/core-api/src/common/correlation.middleware.ts` |
| FR-104 | A failure body must be validated against the shared failure schema before it is shown. | `client.ts` (`errorResponseSchema`) |
| FR-105 | A non-idempotent write must never be retried automatically. | `client.ts` (`idempotent`) |
| FR-106 | An idempotent read may be retried on a retryable failure. | `client.ts` (`RETRY_DELAYS_MS`) |
| FR-107 | An unreachable backend must be distinguishable from an API error. | `client.ts` (`BackendUnavailableError`) |
| FR-108 | Demo mode must serve fixtures and must label them everywhere they surface. | `apps/weft-studio/src/demo/router.ts`; `src/lib/connectivity.ts` |
| FR-109 | A fixture route with no handler must fail loudly rather than return empty data. | `demo/router.ts` (`notFound`) |
| FR-110 | Stale local edits must never be silently overwritten by a newer server revision. | `apps/weft-studio/src/lib/sync/revision.ts` |
| FR-111 | The console must distinguish `clean`, `pending_sync`, `stale` and `conflict`. | `revision.ts` (`detectConflict`) |
| FR-112 | Status must never be communicated by colour alone; tone, glyph and text travel together. | `apps/weft-studio/src/components/ui/StatusPill.tsx`; `Badge.tsx` |
| FR-113 | An empty list must render an explicit empty state, never placeholder rows. | `apps/weft-studio/src/components/ui/EmptyState.tsx` |
| FR-114 | Client telemetry must forward only the error summary and the correlation id — never a payload body. | `apps/weft-studio/src/lib/telemetry.ts` |

### 4.9 Collaboration (FR-115 … FR-124)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-115 | A collaboration session must be created inside the caller's organization and workspace. | `packages/api-contracts/src/index.ts` |
| FR-116 | A comment must record its author, its session, its body, its creation time and the node or edge it is attached to. | `Comment` in `packages/shared-types/src/index.ts` |
| FR-117 | An annotation must record its node and its three-component spatial position. | `Annotation` |
| FR-118 | A concurrent edit must produce a reported conflict, never a silent last-writer-wins. | `SyncConflict` in `apps/weft-studio/src/lib/api/domain.ts` |
| FR-119 | Resolving a conflict must require the `operator` role. | `packages/api-contracts/src/index.ts` |
| FR-120 | A resolved conflict must record the resolver and the resolution time. | `SyncConflict` |
| FR-121 | Presence must show the last-seen time for each participant. | `CollaboratorPresence` |
| FR-122 | Session content must be tenant scoped. | `services/core-api/src/common/tenant.guard.ts` |
| FR-123 | A workflow version with an unresolved conflict must not be published as though it were clean. | `apps/weft-studio/src/lib/sync/revision.ts` |
| FR-124 | Navigating away from unsaved edits must warn rather than discard them silently. | `apps/weft-studio/src/lib/sync/unsaved-changes.tsx` |

### 4.10 Security (FR-125 … FR-140)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-125 | A request without a valid bearer token must be rejected before any data is touched. | `services/core-api/src/common/auth.guard.ts` |
| FR-126 | An invalid token and an expired token must be distinguishable, and the expired case must be retryable. | `services/core-api/src/common/weft-error.ts` |
| FR-127 | A cross-tenant read must be refused. | `services/core-api/src/repositories/base.ts` (`require`) |
| FR-128 | A missing object must be reported as not found rather than as forbidden. | `base.ts` |
| FR-129 | A caller below the required role must be told which role is missing. | `services/core-api/src/common/weft-error.ts` (`insufficientRole`) |
| FR-130 | An ambiguous tenant request must be refused rather than guessed. | `services/core-api/src/common/tenant.guard.ts` |
| FR-131 | Rate limiting must produce a retryable failure. | `services/core-api/src/common/rate-limit.guard.ts` |
| FR-132 | The authorization header must never appear in the logs. | `services/core-api/src/common/logger.ts` |
| FR-133 | Audit metadata must be redacted before it is persisted. | `services/core-api/src/modules/audit/audit.service.ts` |
| FR-134 | The audit trail must be append-only: update and delete must be refused. | `services/core-api/src/repositories/store.ts` (`APPEND_ONLY_TABLES`) |
| FR-135 | The audit trail and its export must be scoped to the requesting organization. | `services/core-api/src/modules/audit/audit.controller.ts` |
| FR-136 | A missing JWT secret with the postgres driver selected must fail startup rather than fall back to a development default. | `services/core-api/src/common/token.service.ts` (`assertConfigured`) |
| FR-137 | An approval must bind to an exact operation fingerprint; changing the arguments invalidates it. | `packages/validation-schemas/src/index.ts` (`approvalDecisionSchema`); `ToolRegistry._build_approval` |
| FR-138 | The emergency stop must block every tool invocation. | `PolicyEngine.check_tool`; `services/agent-runtime/tests/test_security.py` |
| FR-139 | A denied tool pattern must be refused both at registration and at invocation. | `ToolRegistry.register`; `PolicyEngine.check_tool` |
| FR-140 | A secret-protected tool must fail closed when its credential is absent, and must not leak the credential value when it is present. | `PolicyEngine.check_tool`; `services/agent-runtime/tests/test_security.py` |

### 4.11 Recovery (FR-141 … FR-156)

| ID | Requirement | Evidence |
| --- | --- | --- |
| FR-141 | A transient tool failure must be retryable and must then succeed. | `services/agent-runtime/tests/conftest.py` (`FlakyTool`) |
| FR-142 | A provider timeout must be a retryable model error carrying the provider and model. | `services/agent-runtime/src/agent_runtime/errors.py` |
| FR-143 | A provider rate limit must be distinguishable from a generic provider failure. | `errors.py` (`MODEL_RATE_LIMITED`) |
| FR-144 | An invalid model response must not be retried. | `errors.py` (`ModelInvalidResponseError`, `retryable = False`) |
| FR-145 | An unavailable provider must be retried a bounded number of times before the run fails. | `services/agent-runtime/src/agent_runtime/providers/registry.py` |
| FR-146 | A missing provider credential must produce a configuration error naming the variable. | `providers/registry.py` (`get_adapter`) |
| FR-147 | An undeclared provider or model must be rejected as not found, never silently substituted. | `providers/registry.py` (`entry`, `model`) |
| FR-148 | A missing pricing entry must be an error, never a guessed price. | `providers/registry.py` (`PricingConfig.entry_for`) |
| FR-149 | An active run must be cancellable, pausable and resumable, and every transition must be recorded in the event sequence. | `packages/api-contracts/src/index.ts` (`/runs/{runId}/control`) |
| FR-150 | A failed run must be resumable from a recorded retryable checkpoint. | `packages/api-contracts/src/index.ts` (`/replays/{runId}/branch`) |
| FR-151 | A replay must reconstruct the run state by folding the recorded events, not from a stored snapshot. | `packages/api-contracts/src/index.ts` (`/replays/{runId}`) |
| FR-152 | A terminal run must reject further control actions. | `RUN_STATES`, `TERMINAL_RUN_STATES` |
| FR-153 | A trace must be exportable with its payload material redacted. | `packages/api-contracts/src/index.ts` (`/traces/{traceId}/export`) |
| FR-154 | A payload inspection must return the redacted body and say that it is redacted. | `Payload` in `apps/weft-studio/src/lib/api/domain.ts` |
| FR-155 | A branching control with no backend must be disabled with an explanation, never a silent no-op. | `apps/weft-spatial/README.md` §8 |
| FR-156 | The emergency stop must be releasable only by an owner. | `packages/api-contracts/src/index.ts` (`requiredRole: 'owner'`) |

---

## 5. Non-functional requirements

### 5.1 Determinism and reproducibility (NFR-001 … NFR-006)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-001 | The same mission must produce the same plan, including identifiers. | `services/agent-runtime/src/agent_runtime/planning/deterministic.py` |
| NFR-002 | Evaluation scenarios must transform a base case deterministically. | `services/agent-runtime/src/agent_runtime/evaluation/scenarios.py` |
| NFR-003 | The offline provider must be fully deterministic and cost-free. | `services/agent-runtime/src/agent_runtime/providers/simulation.py`; `config/providers.yaml` |
| NFR-004 | The entire pipeline must be runnable offline with no provider credential. | `services/agent-runtime/tests/conftest.py` |
| NFR-005 | Every recorded run must be reconstructable from its event sequence alone. | `packages/event-protocol/src/index.ts` |
| NFR-006 | No displayed number may be invented: scores, costs, latencies and percentages must come from a measurement. | `services/agent-runtime/src/agent_runtime/evaluation/engine.py` |

### 5.2 Security and isolation (NFR-007 … NFR-014)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-007 | Tenant scoping must be enforced at the repository layer, not by hiding UI controls. | `services/core-api/src/repositories/base.ts` |
| NFR-008 | The database must provide a second, database-enforced tenant wall. | `services/core-api/src/repositories/postgres.store.ts` (`app.organization_id`) |
| NFR-009 | No secret may reach a client, a log or an export. | `services/core-api/src/common/logger.ts`; `services/agent-runtime/src/agent_runtime/security/redaction.py` |
| NFR-010 | The default posture must deny: an empty egress allowlist, no unrestricted shell, no arbitrary SQL. | `services/agent-runtime/config/policies/default.yaml` |
| NFR-011 | The audit trail must be append-only and cover every consequential action. | `services/core-api/src/repositories/store.ts` (`APPEND_ONLY_TABLES`) |
| NFR-012 | An agent must never be able to authorize its own operation. | `services/agent-runtime/src/agent_runtime/security/policy.py`; `AGENTS.md` rule 5 |
| NFR-013 | A credential-shaped value must be redacted at every depth before it is persisted or returned. | `redaction.py`; `redactSecrets` |
| NFR-014 | The default policy must fail closed on a missing credential rather than proceed. | `PolicyEngine.check_tool` (secret-protected tools) |

### 5.3 Performance and scale (NFR-015 … NFR-020)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-015 | A list endpoint must be paginated with a stable cursor. | `services/core-api/src/common/pagination.ts`; `packages/shared-types/src/index.ts` (`Paginated`) |
| NFR-016 | The request rate must be bounded per principal and route class. | `services/core-api/src/common/rate-limit.guard.ts` |
| NFR-017 | A tool must be bounded by its own timeout and its own rate limit. | `services/agent-runtime/config/tools.yaml` |
| NFR-018 | A model call must be bounded by a request timeout and a retry bound. | `providers/registry.py`; `agentConfigSchema` (`retryPolicy`) |
| NFR-019 | The event stream must resume rather than replay a whole history. | `apps/weft-spatial/Assets/Scripts/Data/EventStreamClient.cs` |
| NFR-020 | A single graph may hold at most 2000 nodes and 4000 edges. | `packages/validation-schemas/src/index.ts` (`workflowGraphSchema`) |

### 5.4 Observability (NFR-021 … NFR-027)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-021 | Every state change must be a recorded, sequenced event. | `packages/event-protocol/src/index.ts` |
| NFR-022 | Every response must carry a correlation id that is echoed on the response. | `services/core-api/src/common/correlation.middleware.ts` |
| NFR-023 | Every consequential action must leave an audit record. | `services/agent-runtime/src/agent_runtime/tools/registry.py` |
| NFR-024 | The runtime must export metrics for tool invocations, denials, timeouts, model calls and latency. | `services/agent-runtime/src/agent_runtime/telemetry/metrics.py` |
| NFR-025 | A failed request must produce a diagnostic reference a human can act on. | `apps/weft-spatial/Assets/Scripts/Core/WeftApp.cs` (`StageFailed`) |
| NFR-026 | The deployed stack must expose health and dependency status. | `packages/api-contracts/src/index.ts` (`/platform/health`) |
| NFR-027 | The web console must report its own connectivity state honestly. | `apps/weft-studio/src/lib/connectivity.ts` |

### 5.5 Accessibility and comfort (NFR-028 … NFR-033)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-028 | Status must never be communicated by colour alone. | `apps/weft-studio/src/components/ui/StatusPill.tsx` |
| NFR-029 | Text scale must be user-adjustable and must persist. | `apps/weft-spatial/Assets/Scripts/Spatial/Layout/ComfortSettings.cs` |
| NFR-030 | Reduced motion must be honoured and must still deliver the final state. | `apps/weft-spatial/Assets/Scripts/Animation/TransitionController.cs` |
| NFR-031 | Every spatial interaction must be reachable without a headset. | `apps/weft-spatial/Assets/Scripts/Spatial/Interaction/ControllerFallback.cs` |
| NFR-032 | Both seated and standing layouts must be supported. | `ComfortSettings.cs` (`SeatedLayout`) |
| NFR-033 | Every audio cue must have a haptic and a caption equivalent. | `apps/weft-spatial/Assets/Scripts/Audio/` |

### 5.6 Portability and interoperability (NFR-034 … NFR-038)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-034 | The platform must run fully offline for development, demo and test. | `services/agent-runtime/config/providers.yaml` (`simulation`) |
| NFR-035 | The data layer must offer an in-memory driver and a PostgreSQL driver with the same interface. | `services/core-api/src/repositories/store.ts` |
| NFR-036 | The design tokens and glyphs must be generated from a single source and copied to each client. | `apps/weft-studio/scripts/sync-tokens.mjs`; `packages/glyph-assets/scripts/generate-glyphs.mjs` |
| NFR-037 | The Python runtime must mirror, and never diverge from, the TypeScript vocabulary. | `services/agent-runtime/src/agent_runtime/vocabulary.py`; `AGENTS.md` |
| NFR-038 | The REST contract must be generated from the endpoint table so it cannot drift. | `packages/api-contracts/scripts/generate-openapi.mjs`; `scripts/check-openapi.mjs` |

### 5.7 Maintainability (NFR-039 … NFR-042)

| ID | Requirement | Evidence |
| --- | --- | --- |
| NFR-039 | No component may invent an identifier format, enum value, response shape, entity or token. | `AGENTS.md`; `packages/shared-types/src/ids.ts` |
| NFR-040 | Every change must ship with tests that run without external services. | `AGENTS.md` §Verification expectations |
| NFR-041 | Every error must carry a code, a severity, a correlation id, a retryable flag and, where useful, a recovery hint. | `WeftErrorPayload` in `packages/shared-types/src/ids.ts` |
| NFR-042 | The verification sweep must detect contract, glyph and matrix drift. | `scripts/verify.mjs` |

---

## 6. Explicit non-goals

These are things WEFT deliberately does not do. Stating them prevents them
being read as omissions.

| Non-goal | Why |
| --- | --- |
| Unrestricted shell or arbitrary SQL access by an agent | The default policy denies `shell*`, `exec*`, `*sql*`, `db_query*`, `file_write*` and `file_delete*` outright. |
| An agent approving its own operation | Approvals bind to an operation fingerprint and require a human role. |
| Decorative animation | The spatial client renders only what an event envelope binds. |
| A percentage the platform cannot measure | Planning reports stage order, not a fabricated percentage. |
| A model that invents its own tool list | The tool specifications come from the run's granted set. |
| One vendor's model as the only option | The provider registry is configuration-driven; the offline simulation adapter is first-class. |

---

## 7. Traceability

The edge-case matrix in `docs/testing/edge-case-matrix.json` is the
requirement-level test inventory. Each of its 219 cases names, in its
`evidence` field, the file or test that carries the behaviour under test.
The matrix is organised by the same eleven categories as this document's
requirement sections, so a requirement without a case is visible.

| Requirement section | Matrix category | Cases |
| --- | --- | --- |
| 4.1 Mission handling | `mission_handling` | 18 |
| 4.2 Workflow graph | `workflow_graph` | 24 |
| 4.3 Agents | `agents` | 20 |
| 4.4 Connectors | `connectors` | 18 |
| 4.5 Execution | `execution` | 25 |
| 4.6 AI safety | `ai_safety` | 24 |
| 4.7 Spatial experience | `spatial_experience` | 18 |
| 4.8 Web console | `web_console` | 18 |
| 4.9 Collaboration | `collaboration` | 14 |
| 4.10 Security | `security` | 22 |
| 4.11 Recovery | `recovery` | 18 |
| | **Total** | **219** |

---

## 8. Verification status

**What was done.** This document was written by reading the source files it
cites. Every file path in the `Evidence` column exists in the repository at the
time of writing. Every error code named is a member of `ERROR_CODES` in
`packages/shared-types/src/ids.ts`. Every endpoint named is a member of
`ENDPOINTS` in `packages/api-contracts/src/index.ts`. Every enum value named is
a member of the corresponding canonical tuple.

**What was not done.** No requirement was *executed* against a running
system. No test suite was run. In particular:

- The requirements marked with an existing test in the `Evidence` column have
  a test that **exists**; whether it **passes** was not determined here.
- The requirements whose evidence is a source file describe behaviour that was
  read, not behaviour that was observed at runtime.
- The Unity client requirements (FR-087 … FR-100) describe code that has never
  been compiled, because no Unity installation was available.
- The database-backed requirements (NFR-008, FR-013, FR-014, FR-035) describe
  code paths that have never run against a live PostgreSQL instance.
- The temporal orchestration requirements were not verified at all:
  `services/workflow-engine/` currently contains only a `package.json`, two
  TypeScript configurations and two module-resolution scripts. No workflow,
  activity or worker source exists, so no requirement in this document claims
  a Temporal behaviour.

**Authoritative check.** `node scripts/verify.mjs` runs the typecheck, the
test suites and the drift checks. See
[QA manual](../testing/qa-manual.md).
