# Architecture decision records

Nine decisions that shaped WEFT. Each states the context, the decision, the
consequences — and, at the end, exactly what was and was not verified.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-temporal-orchestration-authority.md) | Temporal is the single orchestration authority | Accepted |
| [0002](0002-shared-types-as-vocabulary-source.md) | `@weft/shared-types` is the single source of domain vocabulary | Accepted |
| [0003](0003-python-execution-nestjs-control.md) | Python for model execution, NestJS for control | Accepted |
| [0004](0004-event-driven-visualization.md) | Spatial visualisation is event-driven; no decorative animation | Accepted |
| [0005](0005-postgres-pgvector-knowledge-layer.md) | PostgreSQL with pgvector is the first knowledge layer | Accepted |
| [0006](0006-execution-levels-and-fingerprint-bindings.md) | Execution levels, and approvals bound to an operation fingerprint | Accepted |
| [0007](0007-original-glyph-system.md) | An original glyph system, not an icon library | Accepted |
| [0008](0008-dual-repository-driver.md) | A dual repository driver: in-memory and PostgreSQL | Accepted |
| [0009](0009-event-sourced-execution-history.md) | Execution history is an append-only event log | Accepted |

---

## Format

Each ADR follows the same five sections.

1. **Context** — the problem, the alternatives considered, and why each was
   not chosen.
2. **Decision** — the choice, stated concretely, with the mechanism named.
3. **Consequences** — positive, negative, and neutral, kept separate. The
   negative list is not optional; an ADR with no downsides is not finished.
4. **Verification status** — what was read, what was executed, what remains
   unproven.

## The honesty rule

Every ADR in this directory ends with a **Verification status** section,
and every one of them says something uncomfortable. That is deliberate. The
repository's tenth non-negotiable rule is:

> Never claim a capability is verified when it was not executed in the target
> environment. Record the actual verification status instead.

So:

- ADR 0001 records that the Temporal decision is a **design commitment**,
  because `services/workflow-engine/` has no `src/` directory.
- ADR 0002 records that **no test compares the Python mirror against the
  TypeScript source**, so mirror drift would not be caught by the current
  suite.
- ADR 0003 records that the HTTP boundary between the two services **has
  never been crossed**.
- ADR 0006 records that the mechanism that compares an approval's
  fingerprint at decision time is **not implemented in this repository**.
- ADR 0008 records that the Core API **has no test directory at all**, and
  that the two repository drivers are therefore **not proven equivalent**.
- ADR 0009 records that `nextSequence` is a `MAX`-based counter that is
  **not safe against concurrent writers** without the constraint that the
  absent migrations were expected to supply.

## Writing a new ADR

1. Copy the format of an existing one.
2. Name it `NNNN-kebab-case-title.md` and add it to the table above.
3. Use the repository's commit convention: `docs(adr): record ADR NNNN`.
4. Include the verification section. If the decision is not yet
   implemented, say so and say what exists instead.
