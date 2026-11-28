# WEFT Sequence Diagrams

Three sequences: the mission lifecycle, the realtime event stream, and replay.

**Legend.** Each step is marked with its implementation status:

| Mark | Meaning |
| --- | --- |
| ● | **Implemented.** The step is backed by code that exists in this repository. |
| ○ | **Designed.** The step is specified here but has no implementation in this repository. |
| ◐ | **Partial.** Part of the step exists; the rest does not. |

Status is per step, not per diagram. Where a diagram involves the Temporal
workflow engine, remember that `services/workflow-engine/` currently contains
no `src/` directory.

---

## 1. Mission → plan → execute → approve → trace

The complete lifecycle of an INCIDENT WEAVE mission, from the operator
composing an objective to the trace they read afterwards.

### 1.1 Compose

```
Operator            Studio                 Core API              Agent runtime
   │                   │                       │                      │
   │ objective,        │                       │                      │
   │ outputs,          │                       │                      │
   │ constraints,      │                       │                      │
   │ sources, tools,   │                       │                      │
   │ budget, risk,     │                       │                      │
   │ approval, mode    │                       │                      │
   │──────────────────►│                       │                      │
   │                   │ POST /missions        │                      │
   │                   │ (missionSpecSchema)   │                      │
   │                   │──────────────────────►│                      │
   │                   │                       │ ZodValidationPipe    │
   │                   │                       │ AuthGuard            │
   │                   │                       │ TenantGuard          │
   │                   │                       │ RateLimitGuard       │
   │                   │                       │                      │
   │                   │                       │ defaults applied:    │
   │                   │                       │  budget 5 USD        │
   │                   │                       │  risk  medium        │
   │                   │                       │  mode   simulation   │
   │                   │◄──────────────────────│                      │
   │◄──────────────────│ 201 { data, corrId }   │                      │
```

● Every step. The schema, the defaults and the guard chain all exist. The
`missions` module itself is **not** implemented in `services/core-api` — only
the endpoint table entry exists — so the controller hop is ○.

### 1.2 Plan

```
Operator            Studio              Agent runtime            Planner
   │                   │                      │                       │
   │ POST /missions/   │                      │                       │
   │ {id}/plan         │                      │                       │
   │──────────────────►│                      │                       │
   │                   │ POST /v1/plan       │                       │
   │                   │─────────────────────►│                       │
   │                   │                      │ planner_mode?         │
   │                   │                      │───────►              │
   │                   │                      │ deterministic_plan()  │
   │                   │                      │                       │
   │                   │                      │ seed =               │
   │                   │                      │  org|workspace|      │
   │                   │                      │  mission|objective|  │
   │                   │                      │  version             │
   │                   │                      │                       │
   │                   │                      │ input ───────────────►│
   │                   │                      │◄────────────── output │
   │                   │                      │ 7 nodes, ids from    │
   │                   │                      │ ulid_body_from_seed  │
   │                   │                      │                       │
   │                   │                      │ validate_graph()     │
   │                   │                      │  ├ BROKEN_REFERENCE  │
   │                   │                      │  ├ TOOL_UNAVAILABLE  │
   │                   │                      │  ├ CIRCULAR_..       │
   │                   │                      │  ├ MISSING_JOIN     │
   │                   │                      │  ├ MISSING_OUTPUT   │
   │                   │                      │  └ MISSING_INPUT    │
   │                   │                      │                       │
   │                   │                      │ error?                │
   │                   │                      │ ──► GraphValidation   │
   │                   │                      │     WEFT-GRAPH-001/2/3
   │                   │◄─────────────────────│                       │
   │◄──────────────────│ proposal + report    │                       │
   │                   │                      │                       │
   │ reads stage order, never a percentage    │                       │
```

● The planning pipeline, the deterministic planner, the seven-stage
vocabulary and the validation are implemented and are exercised by
`services/agent-runtime/tests/test_planner.py`.

○ The mission-plan controller and the `MissionPlanProgress` read endpoint are
contract entries without a module implementation.

### 1.3 Execute

```
Runtime            Policy engine       Tool registry       Tool body      Provider
   │                   │                    │                  │             │
   │ ctx.execution_    │                    │                  │             │
   │ level = observe   │                    │                  │             │
   │ (from run mode)   │                    │                  │             │
   │                   │                    │                  │             │
   │ model requests    │                    │                  │             │
   │ tool "incident_   │                    │                  │             │
   │ fixture"          │                    │                  │             │
   │──────────────────►│ check_tool()       │                  │             │
   │                   │                    │                  │             │
   │                   │ 1 emergency stop   │                  │             │
   │                   │ 2 denied ids       │                  │             │
   │                   │ 3 denied patterns  │                  │             │
   │                   │ 4 run allow-list   │                  │             │
   │                   │ 5 level ceiling    │                  │             │
   │                   │ 6 risk → approval?  │                  │             │
   │                   │ 7 secret present?  │                  │             │
   │                   │                    │                  │             │
   │                   │ allowed ──────────►│                  │             │
   │                   │                    │ 4 input schema     │             │
   │                   │                    │ 5 rate limit       │             │
   │                   │                    │ 6 timeout          │             │
   │                   │                    │─────────────────►│             │
   │                   │                    │◄─────────────────│             │
   │                   │                    │ 7 output schema    │             │
   │                   │                    │ 8 audit            │             │
   │                   │                    │ + Evidence record  │             │
   │◄──────────────────┼────────────────────┤                  │             │
   │                   │                    │                  │             │
   │ output fenced + scanned for injection                    │             │
   │◄──────────────────────────────────────────────────────────┤             │
```

● Every step. The policy gates, the registry pipeline, the evidence record
and the injection scan all exist.

### 1.4 Approve

```
Runtime              Policy engine        Approval store        Human reviewer
   │                     │                      │                     │
   │ tool risk = medium  │                      │                     │
   │────────────────────►│ requires_approval    │                     │
   │                     │                      │                     │
   │                     │ fingerprint =        │                     │
   │                     │  sha256({tool_id,    │                     │
   │                     │   version, args})    │                     │
   │                     │                      │                     │
   │                     │ build ApprovalRequest│                     │
   │                     │─────────────────────►│ state: pending      │
   │                     │                      │                     │
   │◄── ApprovalRequiredError (WEFT-POLICY-002) ─┤                     │
   │                     │                      │                     │
   │ tool loop stops: stop_reason =                │                  │
   │   "waiting_for_approval"                      │                  │
   │ run state = waiting_for_approval              │                  │
   │                     │                      │◄── reads operation, │
   │                     │                      │    arguments,       │
   │                     │                      │    fingerprint     │
   │                     │                      │                     │
   │                     │                      │◄── decision        │
   │                     │                      │  { decision,        │
   │                     │                      │    operationFinger- │
   │                     │                      │    print }          │
   │                     │                      │                     │
   │                     │                      │ mismatch? ──► rejected
   │                     │                      │ match ──► approved │
   │                     │                      │  state: approved   │
   │◄── run resumes from the recorded checkpoint     │                  │
```

● The fingerprint construction, the `ApprovalRequiredError`, the decision
schema and the approval record shape all exist.

○ The decision endpoint (`POST /approvals/{approvalId}/decision`) is a
contract entry. The `approvals` module is not implemented in
`services/core-api`.

### 1.5 Trace

```
Runtime           Core API           PostgreSQL          Studio / spatial client
   │                 │                   │                        │
   │ EventEnvelope   │                   │                        │
   │────────────────►│                   │                        │
   │                 │ workflow_events   │                        │
   │                 │  (org, run, seq)  │                        │
   │                 │──────────────────►│                        │
   │                 │                   │                        │
   │                 │ trace_records ◄───┤                        │
   │                 │                   │                        │
   │                 │ GET /traces/{id}  │                        │
   │◄────────────────│ { data, corrId }   │                        │
   │                 │                   │                        │
   │                 │ GET /runs/{id}/events ─────────────────────►│
   │                 │                   │                        │
   │                 │                   │      AppState.DispatchBatch
   │                 │                   │        ├ drop duplicates
   │                 │                   │        └ stop on a gap ──► resubscribe
   │                 │◄──────────── ack { runId, sequence } ──────────┤
   │                 │                   │                        │
   │                 │                   │      VisualStateMapper
   │                 │                   │        ├ agent state     │
   │                 │                   │        └ filament type  │
```

● The event envelope, the sequence guard, the visual-state mapper and the
client's acknowledgement are all implemented. The `runs` and `traces` module
implementations in `services/core-api` are ○.

---

## 2. The realtime event stream

The client protocol is fully specified by
`packages/event-protocol/src/index.ts` and fully implemented on the client
side. The server side is not in this repository.

### 2.1 Connect, subscribe, receive, acknowledge

```
Client                                  Server (gateway — ○ not in this repo)
  │                                              │
  │  WS connect /api/v1/stream                    │
  │─────────────────────────────────────────────►│
  │                                              │
  │  { kind: "subscribe",                         │
  │    runIds: ["run_01AR..."],                    │
  │    workspaceIds: ["wsp_01AR..."],              │
  │    lastAcknowledgedSequence: 12 }              │
  │─────────────────────────────────────────────►│
  │                                              │
  │  { kind: "events", events: [ ... ] }          │
  │◄─────────────────────────────────────────────│
  │                                              │
  │  AppState.DispatchBatch(batch)                │
  │    ├ sequence <= last  → drop (duplicate)     │
  │    ├ sequence > last+1 → gap: stop batch      │
  │    └ else → accept, update last              │
  │                                              │
  │  { kind: "ack", runId: "run_01AR...",         │
  │    sequence: 17 }                             │
  │─────────────────────────────────────────────►│
  │                                              │
  │  { kind: "ping", at: "..." }                  │
  │◄─────────────────────────────────────────────│
  │  { kind: "pong", at: "..." }                  │
  │─────────────────────────────────────────────►│
  │                                              │
  │  { kind: "error", code, message, retryable }  │
  │◄─────────────────────────────────────────────│
  │  → if retryable: resubscribe                 │
```

● The frames, the guard, the acknowledgement and the ping/pong are
implemented. The server is ○.

### 2.2 Reconnect with backoff

```
Client
  │  transport closed
  │  → SetState(Reconnecting)
  │
  │  attempt = 0
  │  delay = 500ms × 2^min(attempt, 6)   capped at 30 000ms
  │  jitter = 0.8 + 0.4 × random           (0.8 … 1.2 of the delay)
  │
  │  sleep(delay)
  │  attempt++
  │  → new transport, SetState(Connecting)
  │  → connect, SetState(Connected), attempt = 0
  │  → SendSubscribeFromAnyThread()
  │       lastAcknowledgedSequence = max over tracked runs
  │              │
  │              ▼
  │        the server replays only what follows
```

● `BackoffDelay`, `RunLoop` and `SendSubscribeFromAnyThread` are implemented
in `EventStreamClient.cs`.

### 2.3 A gap in the stream

```
Client                              Server
  │  last accepted sequence = 12      │
  │◄─── events: seq 13, 14, 16 ─────│   ← 15 is missing
  │                                   │
  │  DispatchBatch:                   │
  │    13 → accept, last = 13         │
  │    14 → accept, last = 14         │
  │    16 → 16 > 14 + 1               │
  │         GapDetected = true        │
  │         LastAckedSequence = 14    │
  │         break                      │
  │                                   │
  │  ack { runId, 14 }                │
  │──────────────────────────────────►│
  │                                   │
  │  resubscribe with                  │
  │  lastAcknowledgedSequence = 14    │
  │──────────────────────────────────►│
  │                                   │
  │◄─── events: seq 15, 16, 17 ──────│
```

● Every step. The client never fabricates the missing event; it asks for it.

---

## 3. Replay

### 3.1 Reconstruct a run

```
Operator              Studio / spatial client         Event store
   │                          │                            │
   │ GET /replays/{runId}     │                            │
   │─────────────────────────►│                            │
   │                          │ read the recorded events    │
   │                          │───────────────────────────►│
   │                          │◄───────────────────────────│
   │                          │  events, in sequence order  │
   │                          │  checkpoints               │
   │◄─────────────────────────│                            │
   │                          │                            │
   │                          │ fold the events:            │
   │                          │  for each event in order:  │
   │                          │   apply the state change   │
   │                          │   record the sequence      │
   │                          │                            │
   │                          │ scrub to sequence k        │
   │                          │  → the scene shows the      │
   │                          │    state at that sequence   │
```

● The replay shapes and the client's sequence guard exist. The `replays`
module in `services/core-api` is ○.

### 3.2 Branch from a checkpoint

```
Operator              Studio / spatial client         Core API        Runtime
   │                          │                            │              │
   │                          │ GET /replays/{runId}/       │              │
   │                          │ checkpoints                │              │
   │                          │───────────────────────────►│              │
   │                          │◄───────────────────────────│              │
   │                          │                            │              │
   │                          │  a checkpoint carries:      │              │
   │                          │   id, runId, sequence,      │              │
   │                          │   nodeId, createdAt,        │              │
   │                          │   retryable, note           │              │
   │                          │                            │              │
   │ selects a retryable checkpoint                        │              │
   │                          │ POST /replays/{runId}/branch│              │
   │                          │───────────────────────────►│              │
   │                          │                            │ start a new  │
   │                          │                            │ run from the │
   │                          │                            │ checkpoint  │
   │                          │                            │─────────────►│
   │                          │◄───────────────────────────│ new run      │
   │                          │  { data: newRun, corrId }   │              │
```

● The checkpoint and branch endpoint shapes exist; the branching behaviour
is ○. The spatial client disables the branch control with an explanation
when there is no backend — never a silent no-op.

---

## 4. Emergency stop

```
Owner                Core API             Policy engine       Running agent
   │                    │                      │                   │
   │ POST /policies/    │                      │                   │
   │ emergency-stop     │                      │                   │
   │───────────────────►│                      │                   │
   │  requires owner    │                      │                   │
   │                    │ set emergencyStop.    │                   │
   │                    │   active = true      │                   │
   │                    │─────────────────────►│                   │
   │                    │                      │                   │
   │                    │                      │  next check_tool: │
   │                    │                      │  emergency stop ──► denied
   │                    │                      │                   │
   │◄───────────────────│ { policy, corrId }    │                   │
   │                    │                      │                   │
   │ any in-flight call is refused; the run records a policy event    │
   │                                                                      │
   │ POST /policies/emergency-stop/release  (owner only)              │
   │──────────────────────────────────────────────────────────►         │
```

● The policy check is implemented and the test suite covers it. The
emergency-stop endpoints are ○.

---

## 5. Verification status

**What was done.** Every step marked ● was read in the source file named in
[system-architecture.md](system-architecture.md). The frame shapes come from
`packages/event-protocol/src/index.ts`; the client behaviour comes from
`apps/weft-spatial/Assets/Scripts/Data/EventStreamClient.cs` and
`Core/AppState.cs`; the policy behaviour comes from
`services/agent-runtime/src/agent_runtime/security/policy.py` and
`tools/registry.py`; the planning behaviour comes from
`services/agent-runtime/src/agent_runtime/planning/`.

**What was not done.** No sequence in this document was executed. The
participating services were not started, no WebSocket was opened, no approval
was granted or denied, no run was traced and no branch was created.

Three steps are ○ because the component does not exist in this repository:
the Temporal orchestration between execute and approve, the realtime gateway
that serves the stream, and the `runs`/`traces`/`approvals`/`replays` modules
in the Core API.

**Authoritative check.** `node scripts/verify.mjs` and `pytest` in
`services/agent-runtime`. See [QA manual](../testing/qa-manual.md).
