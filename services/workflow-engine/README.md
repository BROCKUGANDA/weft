# @weft/workflow-engine

The durable orchestration layer for WEFT. It executes a **published** workflow
version deterministically, records every state change as an
`@weft/event-protocol` envelope, and enforces policy, budgets and approvals
before every consequential step.

## Architecture

```
src/
  runner.ts                     WorkflowRunner interface + documented semantics
  in-memory-runner.ts           InMemoryWorkflowRunner (dev + tests)
  temporal/
    runner.ts                   TemporalWorkflowRunner (client side)
    workflows/workflow-run.ts   the Temporal workflow (needs @temporalio/*)
    activities/                 activity factories (shared by both runners)
  graph/
    executor.ts                 GraphExecutor — shared deterministic semantics
    scheduler.ts                topological scheduling, branch/join/skip logic
    expression.ts               condition expression parser + transforms
  events/event-log.ts           per-run append-only log, monotonic sequence
  policy/policy-guard.ts        execution-level / risk / approval / stop checks
  checkpoints/checkpoint-store.ts named checkpoints; branch = NEW run id
  types.ts                      ports, run context, runner surface
```

### Two runners, one state machine

Durable orchestration state lives **in Temporal** — there is no parallel state
machine. The `GraphExecutor` is the single implementation of the step
semantics, and it is driven twice:

| | `InMemoryWorkflowRunner` | `TemporalWorkflowRunner` |
| --- | --- | --- |
| Durable state | process memory (dev/tests) | Temporal history |
| Timers | injected `waitDelay` activity | `sleep()` from `@temporalio/workflow` |
| Approvals | local resolver registry (`decideApproval`) | signal + `condition()` |
| Event ids | random ULIDs | hash-derived, replay-stable |
| Non-determinism | confined to the injected `ActivityPort` | confined to activities |

Both runners emit the same envelope stream for the same graph and inputs
(ids/timestamps differ; types, sequences and payloads do not).

### Determinism rules (workflow context)

No model calls, `Math.random`, `crypto` randomness or wall-clock timers in the
executor. Identifiers and approval fingerprints use `stableHash` (FNV-1a, two
lanes); `deterministicUlid(seed)` produces ULID-shaped ids purely from seeds.

## Execution semantics (spec §12.5)

1. **Resolve workflow version** — only `status: 'published'` versions start.
2. **Resolve agents/tools** — through the `invokeAgent` / `invokeTool`
   activities (never inside the workflow definition).
3. **Permissions** — `PolicyGuard.authorize` before every consequential step:
   emergency stop → tool deny/allow list → execution level → risk ceiling →
   level-bound approval requirement (an approval flow runs before the step).
4. **Budgets** — a cost/token ledger; `budget.warning` at the warn percentage,
   `budget.exceeded` fails the run (`WEFT-RUN-002`).
5. **Durable execution** — frontier scheduling: sequential by default, a
   `condition` node prunes its non-selected branch (downstream nodes get
   `node.skipped`), `parallel_branch` fans out its children concurrently, and
   `join` waits per strategy `all` / `any` / `count` over live incoming edges.
6. **Validate tool outputs** — the connector runtime validates before results
   cross back; failures are retryable per node policy.
7. **Record events** — every state change is one envelope, sequenced
   1..N per run, validated against `eventEnvelopeSchema`.
8. **Verification gate** — `verifyOutput` activity; on failure:
   `fail_run` / `route_to_exception` / `request_approval`.
9. **Approval gate** — run enters `waiting_for_approval`, emits
   `approval.requested` with an operation fingerprint bound to
   `workflowVersionId + contentHash + nodeId + allowedOperations`; expiry
   produces `run.expired`.
10. **Retry** — node-level `maxRetries` or a preceding `retry` node's scope
    (fixed/exponential backoff), `tool.retry` between attempts, state
    `retrying`.
11. **Exception handlers** — routed by an `error` edge from the failed node,
    else by `handlesKinds`: `retry` (one supervised re-run), `fallback`
    (execute `fallbackNodeId`), `abort`, `notify`. Budget, policy and
    approval failures are never absorbed by handlers.
12. **Persist + finalize** — final payload persisted (`payload.created`),
    `trace.created`, `run.completed` / `run.failed` / `run.cancelled` /
    `run.expired` with the cost/telemetry ledger in `meta`.

Checkpoints are saved after every completed node; branching
(`control: retry_from_checkpoint`) always creates a **NEW run id**, seeds the
new run with the checkpoint's completed outputs and records
`branchedFromRunId` / `branchedFromCheckpointId` on `run.created`.

## Event mapping

Event types and `VISUAL_BINDINGS` come from `@weft/event-protocol` verbatim.
Notable mappings used by the engine:

- `node.entered`/`node.exited` carry `meta.kind` and `meta.name`
- `agent.*` carry `agentRunId`, `tool.*` carry `toolRunId`
- `policy.blocked` carries `meta.code` from the error taxonomy
  (`WEFT-PERM-001`, `WEFT-PERM-002`, `WEFT-POLICY-001`, `WEFT-POLICY-002`)
- `budget.*` carry the ledger snapshot
- `payload.created` carries `payloadRef` only — bodies are fetched separately

## Tests

```bash
npm test            # 26 tests, node:test, no external services
npm run typecheck   # tsc --noEmit (excludes src/temporal/workflows)
```

`npm run typecheck:temporal` typechecks the Temporal workflow itself; it
requires `@temporalio/workflow` from a workspace install (the root install has
not been run in this environment).

## Known notes

- `packages/shared-types/package.json` currently ships an `exports` map that
  Node rejects at runtime (mixed `"."`/`"*"` keys) and its sources use `.js`
  specifiers that only exist after compilation. `scripts/register.mjs` +
  `scripts/resolver.mjs` bridge this for tests and local dev only; production
  builds compile with tsc/bundlers. Once the owning workstream fixes the
  manifest the hook can be dropped.
- `makeId` in shared-types prefixes with the enum key (`workflowVersion_…`),
  not the documented prefix constant; the engine composes ids from
  `ID_PREFIXES` directly so every id matches the canonical regex.
- `code` transform nodes require the connector runtime sandbox and are
  rejected in the orchestration layer by design.
