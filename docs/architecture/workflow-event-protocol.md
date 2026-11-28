# WEFT Workflow Event Protocol

The event envelope, the sequence rules, the resume mechanism, the gap
detection and the mapping from events to what the client renders.

**Vocabulary authority.** `packages/event-protocol/src/index.ts`.
**Implementation.** `packages/event-protocol/src/index.ts` (the schemas and
the helpers), `apps/weft-spatial/Assets/Scripts/Core/AppState.cs` (the
client-side sequence guard), `apps/weft-spatial/Assets/Scripts/Domain/VisualStateMapper.cs`
(the visual mirror).

---

## 1. The envelope

### 1.1 The schema

```ts
eventEnvelopeSchema = z.object({
  eventId: z.string().min(1),
  schemaVersion: z.literal(EVENT_SCHEMA_VERSION),   // 1
  type: z.enum(EVENT_TYPES),
  sequence: z.number().int().nonnegative(),
  occurredAt: z.string().datetime(),
  organizationId: z.string().min(1),
  workspaceId: z.string().optional(),
  workflowId: z.string().optional(),
  workflowVersionId: z.string().optional(),
  runId: z.string().optional(),
  agentRunId: z.string().optional(),
  toolRunId: z.string().optional(),
  nodeId: z.string().optional(),
  edgeId: z.string().optional(),
  correlationId: z.string().min(1),
  payloadRef: z.string().optional(),
  meta: z.record(z.unknown()).optional(),
});
```

Three properties are load-bearing:

- `schemaVersion` is a **literal**, not a number. A client that does not
  understand version 1 rejects the event rather than misreading it.
- `sequence` is a non-negative integer. It is the ordering key.
- `payloadRef` is an **identifier**, not the payload. The body is fetched
  separately through `GET /runs/{runId}/payloads/{payloadId}`, which returns
  the redacted form.

### 1.2 The identifiers

| Field | Prefix | What it points at |
| --- | --- | --- |
| `eventId` | `evt_` | The event itself |
| `organizationId` | `org_` | The tenant |
| `workspaceId` | `wsp_` | The workspace |
| `workflowId` | `wfd_` | The workflow definition |
| `workflowVersionId` | `wfv_` | The exact graph that ran |
| `runId` | `run_` | The workflow run |
| `agentRunId` | `arun_` | One agent's execution inside the run |
| `toolRunId` | `trun_` | One tool invocation |
| `nodeId` | `wfn_` | The graph node |
| `edgeId` | `wfe_` | The graph edge |
| `correlationId` | `req_` | The request that caused it |
| `payloadRef` | `plr_` | The stored payload body |

### 1.3 The thirty-one event types

`EVENT_TYPES` (`packages/event-protocol/src/index.ts`):

| Group | Types |
| --- | --- |
| Run lifecycle | `run.created`, `run.started`, `run.planning`, `run.paused`, `run.resumed`, `run.completed`, `run.failed`, `run.cancelled`, `run.expired` |
| Agent lifecycle | `agent.started`, `agent.progress`, `agent.completed`, `agent.failed`, `agent.cancelled` |
| Tool lifecycle | `tool.started`, `tool.completed`, `tool.failed`, `tool.retry` |
| Approval | `approval.requested`, `approval.completed` |
| Graph traversal | `node.entered`, `node.exited`, `node.skipped`, `edge.traversed` |
| Artefacts | `payload.created`, `trace.created` |
| Governance | `budget.warning`, `budget.exceeded`, `policy.blocked` |
| Platform | `connector.state_changed`, `sync.conflict` |

---

## 2. Sequence semantics

### 2.1 The rule

Sequences are **strictly increasing per run**, with no gaps and no
duplicates. Two helpers in `packages/event-protocol/src/index.ts` express
this.

```ts
isNextSequence(previous: number | undefined, next: number): boolean {
  return previous === undefined ? true : next === previous + 1;
}
```

`findSequenceGap(received: number[])` sorts the received sequences and
reports:

```ts
{ missing: number[], duplicates: number[] }
```

A delta of zero is a duplicate; a delta above one means the sequences in
between are missing.

`packages/event-protocol/test/protocol.test.ts` covers all three cases:
`findSequenceGap([1, 2, 3, 6, 6, 8])` reports `missing: [4, 5, 7]` and
`duplicates: [6]`.

### 2.2 The client's guard

`AppState.DispatchBatch` (`apps/weft-spatial/Assets/Scripts/Core/AppState.cs`)
is the client-side enforcement. For each envelope:

```
if (envelope is null or has no runId) → skip
if (lastSequenceByRun has this run):
    if (envelope.sequence <= last)      → duplicate: count and DROP
    if (envelope.sequence >  last + 1)  → GAP: set GapDetected,
                                          LastAckedSequence = last, BREAK
accept: update last, count Accepted, raise EventReceived
```

Three consequences, and they are the point of the design:

1. **A duplicate is dropped, not applied twice.** A reconnect that replays
   the last few events does not double-apply them.
2. **A gap stops the batch.** The client does not apply event 16 when it has
   not seen 15, because it cannot know what 15 would have changed.
3. **The client never fabricates.** There is no path that invents a missing
   event. The only response to a gap is to ask for it.

### 2.3 The acknowledgement

After a batch is dispatched, the client acknowledges the **last accepted**
sequence, not the highest sequence it saw:

```csharp
if (result.Accepted > 0 && !string.IsNullOrEmpty(result.LastRunId))
    SafeSend(ClientFrames.Ack(result.LastRunId, result.LastAckedSequence));
```

On a gap, `LastAckedSequence` is the sequence *before* the gap, so the
resubscribe asks for exactly what is missing.

---

## 3. Resume

### 3.1 The subscribe frame

```json
{ "kind": "subscribe",
  "runIds": ["run_01AR..."],
  "workspaceIds": ["wsp_01AR..."],
  "lastAcknowledgedSequence": 12,
  "resumeToken": "..." }
```

All three filter fields are optional. `lastAcknowledgedSequence` is how a
client says *"I have everything up to here; send me the rest."*

### 3.2 The resume rule

The client sends the **largest** last-acknowledged sequence among its
tracked runs:

```csharp
long lastAck = 0;
foreach (var runId in _runIds) {
    var seq = appState.LastSequenceFor(runId);
    if (seq > lastAck) lastAck = seq;
}
```

This is conservative in the right direction. A client that has seen less
than the server has will be re-sent events it already has; it will drop them
as duplicates. The alternative — resuming from zero — would re-deliver the
entire history on every reconnect.

### 3.3 The reconnect loop

`EventStreamClient.RunLoop` reconnects with exponential backoff and
jitter:

```
attempt = 0
loop:
    SetState(attempt == 0 ? Connecting : Reconnecting)
    transport = transportFactory()
    transport.Connect(uri, token)
    SetState(Connected)
    attempt = 0
    SendSubscribeFromAnyThread()
    wait for the transport to close
    dispose the transport
    SetState(Reconnecting)
    sleep(BackoffDelay(attempt++))
```

`BackoffDelay`:

```csharp
baseMs = 500 × 2^min(attempt, 6)     capped at 30 000 ms
jitter = 0.8 + 0.4 × random            (0.8 … 1.2 of baseMs)
```

The jitter matters: without it, every client that dropped at the same moment
reconnects at the same moment.

### 3.4 The server frames

| Kind | Payload | Client reaction |
| --- | --- | --- |
| `events` | `{ events: [EventEnvelope] }` | Dispatch the batch, then acknowledge |
| `ack` | `{ sequence }` | The server confirmed the cursor; nothing further |
| `error` | `{ code, message, retryable }` | If `retryable`, resubscribe |
| `ping` | `{ at }` | Reply with `pong` |
| `pong` | `{ at }` | Nothing |

---

## 4. The visual bindings

### 4.1 The table

`VISUAL_BINDINGS` in `packages/event-protocol/src/index.ts` maps each of the
thirty-one event types to an optional `visualState` and an optional
`filament`. The filament vocabulary is `control`, `data`, `approval`,
`error`, `retry`, `result`.

| Event | Visual state | Filament |
| --- | --- | --- |
| `run.created` | — | control |
| `run.started` | — | control |
| `run.planning` | — | control |
| `run.paused` | — | control |
| `run.resumed` | — | control |
| `run.completed` | — | result |
| `run.failed` | — | error |
| `run.cancelled` | — | control |
| `run.expired` | — | error |
| `agent.started` | `preparing` | — |
| `agent.progress` | `thinking` | — |
| `agent.completed` | `success` | — |
| `agent.failed` | `failure` | — |
| `agent.cancelled` | `cancelled` | — |
| `tool.started` | `tool_execution` | — |
| `tool.completed` | `success` | — |
| `tool.failed` | `failure` | — |
| `tool.retry` | `warning` | — |
| `approval.requested` | — | approval |
| `approval.completed` | — | approval |
| `node.entered` | `thinking` | — |
| `node.exited` | `success` | — |
| `node.skipped` | — | — |
| `edge.traversed` | — | data |
| `payload.created` | — | — |
| `trace.created` | — | — |
| `budget.warning` | `warning` | — |
| `budget.exceeded` | `failure` | — |
| `policy.blocked` | — | error |
| `connector.state_changed` | — | — |
| `sync.conflict` | — | — |

Five event types bind to nothing: `node.skipped`, `payload.created`,
`trace.created`, `connector.state_changed` and `sync.conflict`. They are
recorded, queryable and auditable, but they change nothing on screen. A
client must render nothing for them.

### 4.2 The visual state vocabulary

`AGENT_VISUAL_STATES` (`packages/shared-types/src/ids.ts`):

```
dormant · preparing · thinking · tool_execution · awaiting_dependency
verification · success · warning · failure · cancelled
```

### 4.3 The client mirror

`VisualStateMapper` in
`apps/weft-spatial/Assets/Scripts/Domain/VisualStateMapper.cs` is a 1:1
mirror. `VisualStates.Parse` maps the wire string to the enum and falls back
to `Dormant` for an unknown value — a new event type from a newer server
degrades to "nothing happening", not to a crash.

`VisualStateMapper.ScopeOf` adds a second dimension: which spatial object
receives the event. `EventScope` is `Run`, `AgentRun`, `ToolRun`, `Node`,
`Edge`, `Approval` or `Platform`.

### 4.4 The drift check

`packages/event-protocol/test/protocol.test.ts` asserts that **every** event
type has a `VISUAL_BINDINGS` entry:

```ts
for (const type of EVENT_TYPES) {
  assert.ok(type in VISUAL_BINDINGS, `missing visual binding for ${type}`);
}
```

and that specific mappings hold — `agent.started` → `preparing`,
`agent.completed` → `success`, `agent.failed` → `failure`,
`tool.started` → `tool_execution`, `approval.requested` → the `approval`
filament, `run.failed` → the `error` filament.

The Unity mirror is asserted to match by
`apps/weft-spatial/Assets/Scripts/Domain/VisualStateMapper.cs`, whose
comment states: *"any drift from the package is a test failure, not a silent
behaviour change."* That test file does not exist in this repository; the
Unity test suite is listed as absent in
[system-architecture.md](system-architecture.md) §6.

---

## 5. The WebSocket protocol

### 5.1 The client frames

`clientFrameSchema` — a discriminated union on `kind`:

| Kind | Fields |
| --- | --- |
| `subscribe` | `runIds?`, `workspaceIds?`, `lastAcknowledgedSequence?`, `resumeToken?` |
| `ack` | `runId`, `sequence` |
| `ping` | `at` |
| `pong` | `at` |

### 5.2 The server frames

`serverFrameSchema` — a discriminated union on `kind`:

| Kind | Fields |
| --- | --- |
| `events` | `events: EventEnvelope[]` |
| `ack` | `sequence` |
| `error` | `code`, `message`, `retryable` |
| `ping` | `at` |
| `pong` | `at` |

### 5.3 The path

`WS_PATH` is `/api/v1/stream`, declared in
`packages/api-contracts/src/index.ts` and asserted by
`packages/api-contracts/test/contract.test.ts`.

---

## 6. Payload handling

### 6.1 The reference, not the body

`payloadRef` is an identifier. The body lives in the payload store and is
fetched through `GET /runs/{runId}/payloads/{payloadId}`, which returns:

```json
{ "id": "plr_...", "contentType": "application/json",
  "redacted": true, "content": { ... } }
```

`PayloadReference` (`packages/shared-types/src/index.ts`) adds
`storageKey`, `byteSize`, `sha256`, `createdAt` and an optional
`retentionExpiresAt`.

### 6.2 Redaction

The `redacted` flag is not advisory. `PayloadReference.redacted` is set when
the payload was stored through the redacting path, and the Studio's `Payload`
type carries the flag so the inspector can label it.

### 6.3 Inline metadata

`meta` is the only place a small, non-sensitive annotation travels inline
with the event. The schema types it as `z.record(z.unknown())`, and the
convention is that it holds display hints — a stage name, a cost fraction, a
decision — never a payload body.

---

## 7. Writing an event

The rules for producing one:

1. Mint an `evt_`-prefixed id.
2. Set `schemaVersion` to the current literal.
3. Take the next sequence for the run. Never reuse one.
4. Set `occurredAt` to an ISO-8601 timestamp.
5. Set `organizationId` — the event belongs to a tenant, always.
6. Set `correlationId` — the request that caused it.
7. Set `payloadRef` rather than inlining a body.
8. Keep `meta` small and non-sensitive.

---

## 8. Verification status

**What was done.** Every schema, type list, binding and helper in this
document was read in `packages/event-protocol/src/index.ts`. The client
behaviour was read in `EventStreamClient.cs` and `AppState.cs`. The drift
assertions were read in `packages/event-protocol/test/protocol.test.ts`.

**What was not done.**

- No event was produced, published, received or dispatched. The protocol was
  read, not exercised.
- The WebSocket server does not exist in this repository. `services/realtime-gateway/`
  is absent; the frames it would serve are defined only by the package.
- The client-side sequence guard was not run against a live stream. Its
  behaviour is read from the source.
- The claim that the client's `VISUAL_BINDINGS` mirror matches the package
  exactly is asserted by the package's own test and by a comment in
  `VisualStateMapper.cs`; the Unity test file that would prove the mirror
  matches does not exist in this repository.
- The two sample traces in `data/sample-traces/` are hand-authored
  envelopes. Their sequence numbers are strictly increasing and their
  ordering is realistic, but they were not captured from a running system and
  were not parsed by `eventEnvelopeSchema` at runtime.
