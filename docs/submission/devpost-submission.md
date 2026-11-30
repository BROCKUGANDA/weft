# Devpost Submission — WEFT

## Track

**Primary:** Best Unity Track Submission.
**Additional categories:** Best Use of Frontier Models; Best Use of Agentic Workflow.

## One-line description

WEFT is a spatial operating system for human-governed AI teams: a PICO application
where people build, understand and govern real multi-agent workflows, backed by a
NestJS control plane, a Python agent runtime and durable Temporal orchestration.

## The problem

Agent systems are distributed, difficult to understand and hard to govern. Dashboards
show status; they do not convey relationships, dependencies, boundaries and temporal
behaviour. WEFT makes intelligence tangible, autonomy observable and consequential
actions governable.

## What is implemented

- Five Unity environments: Loom, Foundry, Theatre, Replay Chamber, Arena.
- Original Living Loom visual language: 7 custom URP shaders, 53 original glyphs,
  3 themes, generated scenes, event-bound filaments and agent cores.
- WEFT Studio: 31 functional Next.js pages, graph editor, trace explorer, guard,
  approvals, evaluation comparison and cross-tenant-aware API client.
- Core API: 108 contract operations, tenant isolation + PostgreSQL RLS, zod
  validation, policy engine, approval fingerprint binding, append-only audit,
  idempotency and cursor pagination.
- Python agent runtime: provider-independent gateway with simulation adapter,
  typed tool registry, mission planner, output validation, context retrieval,
  redaction, adversarial evaluations and usage-based cost calculation.
- Durable execution: Temporal workflows plus a parity in-memory runner, event log,
  checkpoints, safe branch-from-checkpoint and a realtime WebSocket gateway with
  resume-from-sequence.
- Governance: execution levels, tool allowlists, budgets, approvals and emergency
  stop.
- QA: 219-case edge matrix and offline test suites across every service.

## Demonstration — INCIDENT WEAVE

A defensive, fictional security-incident investigation in simulation mode. Seven
agents (Signal Analyst, Identity Investigator, Evidence Analyst, Threat Assessor,
Verification Agent, Response Planner, Governance Agent) process a supplied event
stream, correlate records, verify claims against evidence and prepare a human-reviewed
response plan. No destructive containment action is executed.

| Time | Beat |
| --- | --- |
| 0:00–0:20 | The WEFT emblem assembles; enter the Loom |
| 0:20–0:45 | Speak/enter the objective; staged plan is produced (no fake percentages) |
| 0:45–1:10 | Agents and connections materialize from the validated plan |
| 1:10–1:40 | Physically manipulate an agent, inspect a tool, move a verification gate |
| 1:40–2:15 | Launch the simulation; agents activate from real recorded backend events |
| 2:15–2:40 | Inspect evidence flow, a tool result and the verifier's check |
| 2:40–2:55 | Show a proposed response action and the human approval boundary |
| 2:55–3:00 | Completed mission and the whole living workflow |

The footage must be captured from the working PICO emulator. AI-generated video must
never be presented as application footage.

## Reproduction

```bash
npm install
npm test
python -m pytest                 # inside services/agent-runtime
node scripts/verify.mjs
npm run dev -w services/core-api
```

With Docker: follow `docs/operations/deployment-guide.md`. With the PICO toolchain:
follow `docs/operations/emulator-guide.md` exactly, including SDK verification,
scene generation, APK build and emulator install.

## Honesty statement — verification status

Verified in the authoring environment: production builds of the shared packages,
the Core API and WEFT Studio (`npm run build`), followed by a live HTTP smoke test
of the built server
(dev sign-in → organization → workspace → mission with conservative defaults);
all shared package tests, 19 Core API tests,
26 workflow-engine tests, 8 gateway tests, 13 connector-runtime tests, 8 evaluation
tests, 132 Python runtime tests, drift checks, YAML/JSON parsing, Unity structural
validation and the 219-case matrix.

**Present in the repository but not verified at runtime here:** the complete Unity
client (103 runtime C# files, 8 URP shaders, 7 generated scenes, the event-to-visual
mapper, all five environments, the input state machine, the three themes and the
glyph rasterizer), the PICO SDK integration hook, and the Docker/Temporal deployment
configuration. Unity, the PICO SDK and Docker are not installed in the authoring
environment, so compilation, shader compilation, emulator launch, APK build and
container startup could not be executed. Live provider adapters are implemented and
mocked in tests but were not called against real endpoints. This is a **verification
gap, not a missing implementation** — the files, logic and tests are all in the repo;
the remaining step is to run them on the target toolchain using
`docs/operations/emulator-guide.md` and `docs/operations/deployment-guide.md`.

## Evidence ledger

`docs/architecture/adr/` records significant decisions; commit history records what
changed in each workstream; each service README records how to run its tests; the QA
manual records the verification sweep. AI-assisted implementation evidence consists of
the actual agent task reports and the resulting commits — not invented tool transcripts.
