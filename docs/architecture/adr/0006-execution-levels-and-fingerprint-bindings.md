# ADR 0006 — Execution levels, and approvals bound to an operation fingerprint

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `services/agent-runtime`, `packages/shared-types`

---

## Context

A multi-agent platform needs to answer one question precisely: **what was
this agent allowed to do?**

The naive answer is a permission list: "this agent may call these tools."
It is insufficient in three specific ways.

**1. Permission lists describe tools, not operations.** Allowing
`http_fetch` is very different from allowing `http_fetch` against a
production endpoint. The capability is the same; the consequence is not.

**2. "Approved" is ambiguous without a binding.** An operator clicks
"approve" in a UI. What exactly did they approve? If the answer is "the
tool", then between the click and the execution the arguments could
change — a different URL, a different query, a different target — and the
approval would silently authorise something nobody saw.

**3. Agents cannot be trusted to police themselves.** If the agent asks
for more authority, and the check is "does the agent's prompt allow it",
then the answer is whatever the agent decides. Self-authorization is the
failure mode that turns a permission system into a suggestion.

The alternatives:

| Model | Assessment |
| --- | --- |
| Per-tool allow-lists only | Cannot distinguish a read from a consequential write of the same tool |
| Per-tool allow-lists plus a human "yes/no" prompt with no binding | The operator approves an operation they did not see |
| Full RBAC with roles per operation | Combinatorial explosion as the tool surface grows |
| **Level plus fingerprint** | Four levels bound every operation; a fingerprint binds each decision to exact content |

## Decision

**Two mechanisms, working together.**

### Mechanism 1 — four execution levels, bound to every operation

`EXECUTION_LEVELS` (`packages/shared-types/src/ids.ts`), ranked 0–3:

| Level | Rank | Meaning |
| --- | --- | --- |
| `observe` | 0 | Read what the run is already entitled to read. Nothing leaves the process. |
| `prepare` | 1 | Produce a change without applying it. |
| `review` | 2 | Produce a change that a human reviews before it is applied. |
| `execute` | 3 | Apply a consequential change, subject to the approval gates. |

The level is fixed at run start by the run's mode:

| Mode | Ceiling |
| --- | --- |
| `simulation` | `observe` |
| `prepared` | `prepare` |
| `authorized` | `execute` |

A tool declares the level it needs (`required_execution_level`). The policy
engine refuses the call when the tool's level exceeds the run's granted
level. `PolicyEngine.check_execution_level_ceiling` raises
`PolicyViolationError` if anything tries to raise the level.

**The granted level never changes during a run.** It is a property of
`ToolContext.execution_level`, set once by `RuntimeState.base_context` from
the mode.

### Mechanism 2 — the operation fingerprint

When a tool's risk requires approval, the registry does not execute. It
builds an `ApprovalRequest` whose `operation.fingerprint` is:

```python
operation_content = json.dumps(
    {"tool_id": definition.id,
     "version": definition.version,
     "arguments": tool_input},
    sort_keys=True)
fingerprint = hashlib.sha256(operation_content.encode()).hexdigest()
```

The tool id, the tool **version** and the **arguments** are all inside the
hash. Change any of them and the fingerprint changes.

The decision payload must carry the fingerprint:

```ts
approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(2000).optional(),
  /** Must match the fingerprint the approver was shown. */
  operationFingerprint: z.string().min(1),
});
```

And the recorded `ApprovalDecision` stores the fingerprint the approver
actually reviewed — so the audit trail shows what was approved, not just
that something was approved.

### Mechanism 3 — no self-authorization

The approval request records `requestedBy` as the requesting **agent**. A
decision must come from a principal with a human role: the decision
endpoint requires the `reviewer` role, and the recorded decision carries
`approverId` and `approverRole`.

An agent therefore cannot be both the requester and the approver of the same
operation. The default policy states it explicitly:
`agent_self_authorization: false`.

### The emergency stop sits above all of it

`PolicyEngine.check_tool` checks the emergency stop **first**, before any
other consideration. While it is active, no tool executes regardless of
grants, levels or approvals. Releasing it requires the `owner` role.

## Consequences

### Positive

- A reviewer can answer "what was this run allowed to do?" precisely: it
  was allowed `observe`, so it could only call tools whose required level
  is `observe`.
- An approval is unambiguous. The approver approved a specific tool
  version with specific arguments, and the fingerprint proves it.
- The approval cannot be laundered. Altering the arguments invalidates the
  fingerprint, so the approval does not apply to the altered operation.
- The emergency stop is total and immediate.

### Negative

- **A fingerprint is opaque to a human.** `sha256:9c22e1aa…` means nothing
  to an operator. The UI must show the *arguments* alongside the
  fingerprint, and the fingerprint is the machine check, not the human
  check.
- **Levels are coarse.** A tool needing `execute` cannot be granted
  "execute, but only for these three hosts" by level alone. That
  refinement needs the per-tool risk classification and the policy rules.
- **An approval decision requires the arguments to be stable.** If an
  upstream step regenerates the arguments after the approval, the
  fingerprint will not match and a fresh approval is required. This is
  correct behaviour and it can be surprising.

### Neutral

Four levels is a deliberate choice over a continuum. It is coarse enough to
be legible to an operator reading a policy, and fine enough to express the
four postures that matter in practice.

## Verification status

**Every mechanism in this decision is implemented and, for the policy parts,
covered by an existing test module. None of it was executed here.**

- `EXECUTION_LEVELS`, `EXECUTION_LEVEL_RANK` and `executionLevelAllows` exist
  in `packages/shared-types/src/ids.ts`. The ordering is asserted by
  `packages/shared-types/test/workflow.test.ts`; its result was **not**
  determined here.
- `RUN_MODE_LEVEL_CEILING` exists in
  `services/agent-runtime/src/agent_runtime/vocabulary.py`.
- `PolicyEngine.check_tool` and `check_execution_level_ceiling` exist in
  `services/agent-runtime/src/agent_runtime/security/policy.py`.
- `ToolRegistry._build_approval` computes the fingerprint as described.
- `approvalDecisionSchema` exists in
  `packages/validation-schemas/src/index.ts`.
- `services/agent-runtime/tests/test_security.py` contains tests for the
  execution-level ceiling, the self-escalation rejection, the risk-based
  approval requirement, the emergency stop, the denied resource patterns
  and the secret-protected tools. **Those tests were not run.**
- The approval **decision endpoint** is a contract entry with no module
  implementation in `services/core-api`; the mechanism that enforces the
  fingerprint match at decision time is therefore **not implemented in this
  repository**. The fingerprint is computed and the decision schema requires
  the field, but nothing here compares them.
