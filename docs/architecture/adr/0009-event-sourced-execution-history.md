# ADR 0009 — Execution history is an append-only event log, not a mutable state table

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `services/core-api`, `packages/event-protocol`

---

## Context

WEFT has to answer questions about a run that finished weeks ago:

- What did the agent actually do, in what order?
- Which tool calls were denied, and why?
- What did the human see when they approved the operation?
- If the platform had behaved differently, where would the difference have
  shown up?

Three ways to store a run's history:

**A mutable state table.** One row per run, updated as the run progresses.
Simple, fast to read, cheap to query. But it stores the *present* and
discards the *path*. The trace becomes a summary, and a summary cannot be
replayed. When a defect is found six weeks later, there is nothing to
reconstruct.

**A snapshot per state change.** Every transition writes the full state.
Queryable and replayable, but the write cost grows with the size of the
state, and the number of rows is enormous. Worse, the *decisions* are still
lost: two runs that reach the same state by different routes look
identical.

**An append-only event log.** Every state change is an immutable record.
The current state is derived by folding the log. The path is preserved
because the log *is* the path.

The third is what an operator actually wants from a system that governs
consequential actions. But it has a real cost, and it is worth being honest
about that cost.

## Decision

**Execution history is an append-only event log. The current state of a run
is derived from it, never stored as the authority.**

### The rules

1. **Events are immutable.** There is no update and no delete on
   `workflow_events`. `APPEND_ONLY_TABLES` in
   `services/core-api/src/repositories/store.ts` lists `audit_events`, and
   `assertAppendOnly` refuses a write to an append-only table.
2. **Sequences are strictly increasing per run.** No gaps, no duplicates.
   `isNextSequence` and `findSequenceGap` in
   `packages/event-protocol/src/index.ts` express the rule, and the client
   enforces it independently in `AppState.DispatchBatch`.
3. **The state is a fold.** The REPLAY CHAMBER reconstructs a run by
   applying events in sequence order. The live view applies them as they
   arrive. The trace summarises them. All three read the same log.
4. **A payload body is referenced, not inlined.** An event carries
   `payloadRef`; the body is fetched separately and redacted. The log stays
   small and a body can have its own retention policy.
5. **The audit trail is a second, stronger log.** `audit_events` records
   *who did what*, including denied attempts, and is append-only at the
   repository layer. It is not a projection of the event log; it is
   independent, because it must survive the event log being unavailable.

### What this makes possible

| Question | Answerable? |
| --- | --- |
| What happened? | Yes — the log is the answer |
| In what order? | Yes — the sequence |
| What was denied and why? | Yes — `policy.blocked` plus the audit trail |
| What did the approver see? | Yes — the approval event's fingerprint, plus the audit decision |
| What would happen if X had been different? | Yes — the log can be folded differently |
| What is the run's state now? | Yes — fold the log |

### The cost, stated plainly

- **Storage grows without bound** unless retention is applied. This is why
  `PayloadReference.retentionExpiresAt` and
  `ContextSource.retentionDays` exist, and why the ERD records a retention
  column on the entities that need one.
- **Reading the current state is a fold**, which is more expensive than
  reading a row. The mitigation is that the *current* state is also
  projected into `workflow_runs` for list endpoints, while the log remains
  the authority. A projection can be rebuilt from the log at any time.
- **The log is append-only, so a correction is a new event, not an edit.**
  This is correct for an audit trail and slightly awkward for ordinary
  application state. The trade is deliberate.

### Interaction with the event protocol

The event protocol (`packages/event-protocol/src/index.ts`) is the shared
definition of the log's record shape. It is a separate concern from the
database's storage of it, and from ADR 0001's Temporal history.

Three distinct histories, three distinct questions:

| History | Question |
| --- | --- |
| Temporal's workflow history | What did the **orchestrator** decide? |
| WEFT's `workflow_events` | What **changed in the domain**? |
| `audit_events` | **Who** did what, including denied attempts? |

Conflating them is the mistake this ADR exists to prevent.

## Consequences

### Positive

- A run is fully reconstructable from its log, at any point in its history.
- The live view, the trace and the replay cannot disagree: they are three
  readings of one log.
- A defect found later can be diagnosed by replaying the log rather than
  guessing from a summary.
- Denied operations are recorded, not merely absent. "What did it try to
  do that it was not allowed to do?" is answerable.
- The audit trail survives independently of the event log.

### Negative

- **Unbounded growth.** Retention must be applied deliberately.
- **A fold is not free.** The current-state projection exists to keep
  list endpoints cheap, which introduces the possibility of the projection
  drifting from the log. A rebuild mechanism is therefore required.
- **Corrections are awkward.** A mistake in the domain is fixed by a new
  event, not an edit. This is the point, but it is a change in how the
  platform is operated.
- **Two logs to reason about.** The event log and the audit trail overlap
  and can confuse a reviewer.

### Neutral

The payload store is separate from the log for a reason: a body can be
large, can have a different retention policy, and must be redacted
independently of the envelope that points at it.

## Verification status

**The event protocol and the client-side fold are implemented. The
persistence of the log is not.**

- `packages/event-protocol/src/index.ts` defines the envelope, the sequence
  helpers and the gap detector.
  `packages/event-protocol/test/protocol.test.ts` asserts the sequence
  behaviour and the gap detection; its result was **not** determined here.
- `apps/weft-spatial/Assets/Scripts/Core/AppState.cs` implements the
  client-side fold and the sequence guard. It was read, not executed.
- `services/core-api/src/repositories/schema-map.ts` lists
  `workflow_events` with the scalar columns `runId`, `seq`, `type`,
  `occurredAt`, `correlationId`, `workspaceId`, `workflowVersionId`,
  `nodeId`, `edgeId`, `agentRunId`, `toolRunId`, `payloadRef`. The physical
  table's DDL is **not in this repository** — `services/core-api/migrations/`
  does not exist.
- `PostgresStore.nextSequence` computes the next sequence with
  `SELECT COALESCE(MAX(seq), 0) + 1`. That is a `MAX`-based counter, which
  is **not safe against concurrent writers without a lock**; the absent
  migrations were expected to supply the constraint. This is recorded as an
  open item in the [QA manual](../../testing/qa-manual.md).
- `APPEND_ONLY_TABLES` and `assertAppendOnly` exist and are applied by
  `PostgresStore.patch` and `PostgresStore.remove`. The same immutability
  for `workflow_events` is a design intent: the constant currently lists
  only `audit_events`.
- **The REPLAY CHAMBER's fold is not implemented.** The replay endpoint is
  a contract entry with no module implementation in `services/core-api`.
- The two sample traces in `data/sample-traces/` are hand-authored logs
  with strictly increasing sequences. They were not captured from a running
  system and were not parsed by `eventEnvelopeSchema` at runtime.
