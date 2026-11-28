# ADR 0001 — Temporal is the single orchestration authority

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `services/workflow-engine`

---

## Context

A WEFT run is a long-lived, resumable, human-interruptible process. It
survives a network partition between the agent runtime and the API. It waits
for a human to decide an approval that may come hours later. It must be
possible to look at a run from the REPLAY CHAMBER weeks afterwards and
reconstruct exactly what happened.

The obvious failure mode of a multi-agent platform is that orchestration
logic spreads across the API, the runtime and the client. Each service
believes it owns the state machine. The result is a system where "what is
the run doing right now?" has no single answer, and where resuming after a
crash means guessing.

The alternatives were:

| Option | Assessment |
| --- | --- |
| A database row per run, polled | Simple, but the run's progress is not a durable execution. A crashed process loses everything that was not in the row. |
| A queue of messages | Work is distributed, but the *ordering* and the *resumability* of a single run are not expressed. A run interrupted at an approval cannot be resumed; it can only be restarted. |
| The API orchestrating in-process | The API becomes the bottleneck and a single point of failure. Restarting the API restarts every run. |
| A durable workflow engine | The run becomes a first-class durable object with a history, a deterministic replay and a timer that survives a restart. |

## Decision

**Temporal is the single orchestration authority. No other component may
decide what a run does next.**

Concretely:

1. A run's lifecycle — node ordering, timers, retries, waiting for an
   approval, waiting for a human — lives in a Temporal workflow.
2. The agent runtime is a **worker**. It executes activities; it does not
   decide what comes next.
3. The Core API records and serves state. It does not advance a run.
4. The realtime gateway fans out events. It does not advance a run.
5. The clients render. They never advance a run.

The task queue is `weft-workflow`
(`infrastructure/docker/docker-compose.yml` sets
`TEMPORAL_TASK_QUEUE: weft-workflow`); the namespace setup is documented in
`infrastructure/temporal/namespace-setup.md`.

## Consequences

### Positive

- **A run is replayable.** Temporal's event history is the authoritative
  record of the orchestration decisions, which pairs with WEFT's own event
  protocol for the *domain* state changes.
- **An approval is a wait, not a poll.** The workflow can suspend on a
  signal — the human's decision — and resume when it arrives, whether that
  is four seconds or four days later.
- **Crash recovery is free.** A worker that dies mid-run is replaced; the
  workflow continues from its last recorded activity.
- **One answer to "what is the run doing".** The workflow's state is the
  answer, and the API reads it rather than inferring it.

### Negative

- **Two event systems.** Temporal has its own history; WEFT has its own
  event protocol for domain state changes. They are not the same thing and
  must not be conflated: Temporal's history answers "what did the
  orchestrator decide", WEFT's events answer "what changed in the domain".
  Correlating them is a real cost.
- **Determinism constraints.** Workflow code must be deterministic. The
  agent runtime's non-deterministic work — model calls, tool calls — belongs
  in activities, never in workflow code.
- **An extra service.** Temporal and its database are more to operate.

### Neutral

The `services/workflow-engine/package.json` declares `@temporalio/client`,
`@temporalio/worker` and `@temporalio/workflow` at `^1.11.0`, and the
compose file runs `temporalio/auto-setup:1.24.2`.

## Verification status

**The decision is recorded and the dependency is declared. The
implementation is not in this repository.**

`services/workflow-engine/` currently contains:

- `package.json` — declaring the three `@temporalio/*` dependencies.
- `tsconfig.json` and `tsconfig.temporal.json` — the latter excluding
  `src/temporal/workflows/**/*.ts` from the base build.
- `scripts/register.mjs` and `scripts/resolver.mjs` — a Node module
  resolution hook that maps the `@weft/*` package specifiers onto their
  TypeScript sources for local test runs, working around an `exports` map
  that Node rejects.

There is **no `src/` directory and no test directory**. No workflow, no
activity and no worker exists. No Temporal server was started and no
workflow was executed.

Every statement in this ADR about Temporal behaviour is therefore a
**design commitment**, not an observation. The repository contains no
evidence that a run has ever been orchestrated by Temporal.

See [system-architecture.md](../system-architecture.md) §6 for the full list
of absent components, and [sequence-diagrams.md](../sequence-diagrams.md) for
the steps marked ○.
