# WEFT Documentation

**The Spatial Operating System for Human-Governed AI Teams.**

WEFT turns multi-agent AI systems into spatially understandable, physically
manipulable environments. Users design agent teams, convert objectives into
executable workflows, connect real tools, define governance boundaries, run
authorized workflows, inspect actual tool outputs, replay complete runs and
evaluate configurations against each other.

---

## How to read this documentation

Every document in this tree follows the same honesty rule, taken from
`AGENTS.md`:

> Never claim a capability is verified when it was not executed in the target
> environment. Record the actual verification status instead.

Each document that describes software behaviour ends with a **Verification
status** section. It states, precisely, what was read from the source, what was
executed, and what remains unverified. Nothing in this tree claims that the
Unity client was compiled, that the PICO SDK was confirmed, that a PostgreSQL
migration ran, or that a Temporal workflow executed — because none of those
things happened in the environment where this documentation was written.

---

## Index

### Product

| Document | What it covers |
| --- | --- |
| [Product requirements](product/requirements.md) | Personas, journeys, functional requirements (FR-001…) and non-functional requirements (NFR-001…). |
| [Functional specification](product/functional-specification.md) | Module-by-module behaviour for all fifteen product modules. |
| [Mission library](product/mission-library.md) | The ten mission templates with inputs, expected outputs, risk and required approvals. |

### Architecture

| Document | What it covers |
| --- | --- |
| [System architecture](architecture/system-architecture.md) | Component diagram, responsibilities, data flow, deployment topology. |
| [Sequence diagrams](architecture/sequence-diagrams.md) | Mission → plan → execute → approve → trace; the realtime event stream; replay. |
| [Agent protocol](architecture/agent-protocol.md) | The agent contract, tool-calling contract, structured output, evidence and budget. |
| [Tool execution protocol](architecture/tool-execution-protocol.md) | The tool registry contract, risk classification and sandbox rules. |
| [Workflow event protocol](architecture/workflow-event-protocol.md) | The event envelope, sequence semantics, resume, gap detection, visual bindings. |
| [Architecture decision records](architecture/adr/) | Nine ADRs covering the decisions that shaped the platform. |

### Data

| Document | What it covers |
| --- | --- |
| [Entity relationship model](database/erd.md) | Every persisted entity, its tenant columns, relationships and retention. |

### API

| Document | What it covers |
| --- | --- |
| [API reference](api/api-reference.md) | Endpoint groups, auth model, pagination, idempotency, correlation ids, error envelope and the error code table. |

### Design system

| Document | What it covers |
| --- | --- |
| [Design system](design-system/design-system.md) | Tokens, colour rules, type scale, spacing, motion, materials, component inventory and state matrix. |
| [Glyph specification](design-system/glyph-specification.md) | The fifty-three glyphs across six families, geometry rules and usage rules. |

### Spatial UX

| Document | What it covers |
| --- | --- |
| [Interaction guide](spatial-ux/interaction-guide.md) | Gestures, input states, navigation modes, comfort controls, onboarding. |
| [Animation specification](spatial-ux/animation-specification.md) | Micro and macro animation catalogue with timings and easings. |

### Security

| Document | What it covers |
| --- | --- |
| [Threat model](security/threat-model.md) | Sixteen threat classes mapped to the code paths that mitigate them. |
| [Governance model](security/governance-model.md) | Execution levels, the policy engine, approval binding, emergency stop, audit. |

### Testing

| Document | What it covers |
| --- | --- |
| [QA manual](testing/qa-manual.md) | How to run the test suites, the environments, evidence capture. |
| [Edge-case matrix](testing/edge-case-matrix.md) | The human-readable view of the matrix. |
| [`edge-case-matrix.json`](testing/edge-case-matrix.json) | The machine-readable matrix: 229 cases across eleven categories, unique ids. |

### Operations

| Document | What it covers |
| --- | --- |
| [Deployment guide](operations/deployment-guide.md) | Local and containerised deployment, configuration, migration, seeding. |
| [Emulator guide](operations/emulator-guide.md) | PICO emulator and CLI procedure, with explicit verify-at-implementation-time steps. |
| [Troubleshooting guide](operations/troubleshooting-guide.md) | Symptom → cause → remedy for the failure modes the code can actually produce. |

### Submission

| Document | What it covers |
| --- | --- |
| [Devpost submission](submission/devpost-submission.md) | Competition submission text, the INCIDENT WEAVE demo script, reproduction steps, and an honesty statement. |

### Fixture data

| Document | What it covers |
| --- | --- |
| [Demo data and fixtures](../data/README.md) | The fictional demo corpus: missions, adversarial evaluation cases, safe tool fixtures and sample traces. |

---

## The canonical vocabulary

These documents never invent an identifier, an enum value, an error code or an
endpoint. The authority for each is a package under `packages/`:

| Authority | Location |
| --- | --- |
| Identifiers, enums, domain types, graph model | `packages/shared-types/src/` |
| Runtime validation schemas | `packages/validation-schemas/src/index.ts` |
| Event envelope, WebSocket frames, visual bindings | `packages/event-protocol/src/index.ts` |
| REST endpoint table and generated OpenAPI | `packages/api-contracts/src/index.ts`, `packages/api-contracts/openapi.json` |
| Design tokens and the three themes | `packages/design-tokens/src/tokens.json` |
| The original glyph family | `packages/glyph-assets/assets/manifest.json` |

The Python runtime mirrors the same vocabulary in
`services/agent-runtime/src/agent_runtime/vocabulary.py` and `ids.py`, because
it cannot import TypeScript. The Unity client mirrors it again in
`apps/weft-spatial/Assets/Scripts/` because it cannot import the packages at
build time. Where a mirror drifts from its source, the source wins and the
drift is a defect.

---

## The five environments

WEFT is a spatial client. The same platform is presented through five
environments, each a scene in the Unity project and each a working surface in
the Studio console:

| Environment | Purpose |
| --- | --- |
| **THE LOOM** | Mission graph workspace — authoring a workflow in space. |
| **THE FOUNDRY** | Agent authoring — configuring an intelligent core. |
| **THE THEATRE** | Live execution — running a mission with real events. |
| **THE REPLAY CHAMBER** | History and debugging — reconstructing a run from its events. |
| **THE ARENA** | Evaluation — comparing configurations against adversarial suites. |

The governance layer, **WEFT GUARD**, is not an environment but a surface
available in all of them: execution levels, the permission matrix, budgets,
approval configuration and the emergency stop.

---

## Repository map

```
weft/
├── apps/
│   ├── weft-spatial/     # Unity 6 + PICO OS 6 spatial client
│   └── weft-studio/      # Next.js 15 web console
├── services/
│   ├── core-api/         # NestJS control plane
│   ├── agent-runtime/    # Python model/tool/agent execution runtime
│   └── workflow-engine/  # Temporal orchestration
├── packages/             # The canonical vocabulary (6 packages)
├── infrastructure/       # docker, database, temporal, monitoring, secrets
├── data/                 # demo missions, fixtures, safe tool fixtures, sample traces
├── docs/                 # this tree
└── scripts/              # verification and generation scripts
```

---

## Running the verification sweep

The repository ships its own checks. From the repository root:

```bash
npm ci
npm run typecheck
npm test
node scripts/verify.mjs
```

`scripts/verify.mjs` runs typecheck, the tests, the OpenAPI drift check, the
glyph drift check, the edge-matrix check, the YAML syntax check, the Unity
structure check, and — if a stack is already listening — a live-service probe.
It prints one `PASS`/`FAIL`/`SKIP` line per check and a single verdict.

See [QA manual](testing/qa-manual.md) for what each check does and what it
does not cover.

---

## Verification status of this documentation set

- **Source-grounded.** Every behavioural statement in this tree was written by
  reading the files it names. Where a document cites a file path, that path
  exists in the repository at the time of writing.
- **Executed and recorded.** Every claim in this tree about *current*
  verification state defers to
  [`verification-ledger.md`](operations/verification-ledger.md), which records
  dated, per-subsystem results (commands run, PASS/FAIL/SKIP with evidence).
  `npm test`, `npm run typecheck`, `node scripts/verify.mjs`,
  `node scripts/verify.mjs --strict`, the drift checks and `pytest` have all
  been executed; their latest outcomes are in the ledger, not duplicated here.
- **The edge-case matrix is machine-checked.** The 229 cases in
  `docs/testing/edge-case-matrix.json` are really parsed and counted by
  `node scripts/check-edge-matrix.mjs --strict` (unique ids enforced) in the
  sweep and in CI.
- **The Unity client was never compiled.** `apps/weft-spatial` has never been
  opened in Unity, never compiled, and never rendered. Its own
  `README.md` states this; see also
  [Emulator guide](operations/emulator-guide.md).
- **The PICO SDK release is unconfirmed.** It is `RELEASE-TO-CONFIRM` in
  `apps/weft-spatial/Packages/manifest.json` and must be confirmed by a human
  against the PICO developer portal before a first build.
- **The database schema was applied only in provisioned environments.**
  `migrate.sh` runs against real PostgreSQL in the CI provisioned-smoke job
  (and the RLS smoke proves tenant isolation there). On hosts without Docker
  it remains SKIP-BLOCKED; see the ledger for the current state per
  environment.
