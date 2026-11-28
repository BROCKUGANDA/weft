# ADR 0002 — `@weft/shared-types` is the single source of domain vocabulary

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** every component

---

## Context

WEFT spans TypeScript services, a Python runtime, a Next.js console and a
Unity client. Four languages, four places where an identifier format or an
enum value could drift, and a platform whose entire value proposition is
that what the Studio shows is what the runtime did.

The concrete risk: the Core API returns `"waiting_for_approval"`, the Studio
checks for `"awaiting_approval"`, and the spatial client renders a third
spelling. Nothing breaks. The run simply never appears to need approval —
the most dangerous possible failure, because it is silent.

The repository's own rule already states the answer
(`AGENTS.md`): *"Nothing in this repository may invent its own identifier
format, enum value, API response shape, database entity or design token."*
What was missing was the mechanism that makes the rule enforceable rather
than aspirational.

## Decision

**`packages/shared-types` is the single source of the domain vocabulary.
Every component imports it, mirrors it, or is generated from it. No
component invents a value.**

### The contract

```ts
ID_PREFIXES = { organization: 'org', workspace: 'wsp', mission: 'mis',
  missionVersion: 'misv', agent: 'agt', agentVersion: 'agv',
  toolDefinition: 'tool', toolVersion: 'tlv', connectorInstance: 'cnx',
  workflowDefinition: 'wfd', workflowVersion: 'wfv', workflowNode: 'wfn',
  workflowEdge: 'wfe', workflowRun: 'run', agentRun: 'arun',
  toolRun: 'trun', traceRecord: 'trc', payloadReference: 'plr',
  approval: 'apr', auditEvent: 'aud', ... } as const;
```

The grammar is a prefixed ULID: `^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$`. The
character class is Crockford base32 without `I`, `L`, `O` or `U` — the four
characters that are ambiguous when read aloud or copied by hand.

### The three mechanisms of enforcement

**1. A shared grammar, not a shared runtime.**

| Component | Language | How it obeys |
| --- | --- | --- |
| Core API, Studio, event protocol | TypeScript | Imports the package directly |
| Agent runtime | Python | Mirrors it in `vocabulary.py` and `ids.py` |
| Spatial client | C# | Mirrors it in `Domain/DomainEnums.cs` and `Domain/VisualStateMapper.cs` |

The mirrors are explicit and reviewable rather than implicit. `AGENTS.md`
requires a change in `packages/shared-types` to be mirrored in
`services/agent-runtime/src/agent_runtime/` in the same commit.

**2. A typed identifier brand.**

```ts
export type Branded<K extends string, B extends string> =
  string & { readonly __brand: `${K}:${B}` };
```

`OrganizationId` and `WorkspaceId` are different types. A function that
takes an `OrganizationId` cannot be passed a `WorkspaceId` without an
explicit cast. The compiler catches the mix-up that a runtime check would
only catch in production.

**3. A runtime guard.**

`makeId(kind, suffix)` throws on an unknown kind or a malformed suffix.
`isWeftId(value)` is the runtime predicate. The Python `make_id` mirrors
both. The C# client mirrors the *values*, not the functions — it is a
consumer, not a minter.

### What this buys

- The Studio and the runtime agree on what `waiting_for_approval` means,
  because they read the same declaration.
- The `idKind()` helper can tell an agent id from a run id without a
  lookup table.
- The spatial client can degrade gracefully: `VisualStates.Parse` returns
  `Dormant` for an unknown string, so a newer server does not crash an older
  client.

## Consequences

### Positive

- A silent vocabulary drift becomes a compile error, a type error or a
  visible defect.
- The identifier prefixes are readable: an operator reading an audit entry
  sees `apr_…` and knows it is an approval.
- The Python mirror is a single, small file (`vocabulary.py`, 172 lines) that
  is trivial to diff against the TypeScript source.

### Negative

- The Python mirror is a *copy*, and copies drift. The mitigation is the
  same-commit rule in `AGENTS.md` and a review that checks the mirror. This
  is a real, ongoing cost.
- The C# mirror is a second copy.
- `Branded` types add friction at the boundary between the branded world and
  untyped JSON.

### Neutral

Adding a new identifier requires: a new entry in `ID_PREFIXES`, a new
branded type, a `makeId` case, and a mirror in Python and C#. That is
deliberately more than adding a string.

## Verification status

**The package exists and is complete. The drift-prevention claims are
design properties, not measurements.**

- `packages/shared-types/src/ids.ts`, `workflow.ts`, `agents.ts` and
  `index.ts` exist and were read in full.
- `packages/shared-types/test/workflow.test.ts` exists and asserts the
  execution-level ordering and the run-state terminality. Its result was
  **not** determined here.
- **No test in this repository compares the Python mirror against the
  TypeScript source.** `services/agent-runtime/tests/` covers behaviour,
  not vocabulary parity. A mirror drift would not be caught by the current
  test suite.
- **No test in this repository compares the C# mirror against the TypeScript
  source** either. The Unity test suite is absent.

This is the most important limitation in this ADR: the enforcement of the
"no invention" rule is currently by review discipline, not by an automated
check. Adding a parity test between `packages/shared-types/src/ids.ts` and
`services/agent-runtime/src/agent_runtime/vocabulary.py` is the obvious next
step and is recorded in the open items of the QA manual.

See [requirements.md](../../product/requirements.md) NFR-037 and NFR-039.
