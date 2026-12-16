# QA Manual

## Test layers

| Layer | Command | External services |
| --- | --- | --- |
| Shared packages | `npm test` (root) | None |
| Core API | `npm test -w services/core-api` | None (memory driver) |
| Workflow engine | `npm test -w services/workflow-engine` | None (in-memory runner) |
| Realtime gateway | `npm test -w services/realtime-gateway` | None (fake sockets) |
| Connector runtime | `npm test -w services/connector-runtime` | None |
| Evaluation service | `npm test -w services/evaluation-service` | None |
| Agent runtime | `cd services/agent-runtime && python -m pytest` | None (respx mocks) |
| Studio units | `npm test -w apps/weft-studio` | None |
| Studio e2e | `npm run test:e2e -w apps/weft-studio` | Local Next dev + route interception |
| Unity | EditMode + PlayMode in Unity 6 | PICO SDK/emulator for XR paths |
| Full sweep | `node scripts/verify.mjs` | Services optional (SKIP when absent) |

## Verification sweep

`scripts/verify.mjs` (also `make verify`) checks, in order:

1. TypeScript typecheck across all workspaces.
2. Test suites across all workspaces and Python pytest.
3. OpenAPI drift — regenerates from the endpoint table.
4. Glyph drift — regenerates all 56 assets and asserts the generated markup is inert
   (no script elements, event handlers, or hrefs).
5. Vocabulary parity — TS/Python identifier, enum, error-code and HTTP-status
   mirrors must agree (`scripts/check-vocabulary-parity.mjs`).
6. Edge matrix — parses `docs/testing/edge-case-matrix.json` and verifies at least
   210 unique case ids.
7. YAML syntax of all configuration files.
8. Unity project structure (including the README contradiction guard) and C#
   delimiter/newline lint (not a Unity build).
9. Live service probe (SKIP when nothing listens on 4000/4001/5432/6379).

`node scripts/verify.mjs --strict` turns every SKIP into a failure except the
live-services probe. CI (`.github/workflows/ci.yml`) runs dedicated jobs rather
than one sweep: lint/typecheck, unit tests, Python tests, OpenAPI/glyph/edge-matrix/
vocabulary drift checks, a studio job, security audits, Docker image builds, and a
provisioned-smoke job (Postgres + Temporal services applying migrations and running
the RLS/Temporal smokes). Per-check results with dates live in
[`docs/operations/verification-ledger.md`](../operations/verification-ledger.md).

## Edge-case matrix

`docs/testing/edge-case-matrix.json` contains **229** cases across 11 categories:
mission handling, workflow graph, agents, connectors, execution, AI safety, spatial
experience, web console, collaboration, security and recovery. Each case has an id,
description, preconditions, steps, expected behaviour, recovery, severity, automation
status and evidence reference. `scripts/check-edge-matrix.mjs` enforces uniqueness and
the minimum count.

## Manual checks before a release

- Fresh install: `npm ci`, then all unit suites, then `python -m pytest`.
- Start the in-memory API and exercise sign-in → mission → workflow → validation →
  simulation run → trace → replay with the Studio UI.
- Confirm cross-tenant denial and emergency stop through the Studio Guard page.
- With Docker available: bring up the core profile, run migrations and seed, then
  verify the same flow against PostgreSQL.
- With the PICO toolchain available: follow `docs/operations/emulator-guide.md`,
  generate scenes, build the APK, install in the emulator and capture the
  INCIDENT WEAVE demonstration.
- Capture evidence (test output, commit hashes, build logs, emulator footage) in the
  agent execution ledger and submission document. Do not present unverified steps
  as completed.

## Provisioned-environment smoke tests

These require a real database, Temporal server or provider credential and SKIP
cleanly otherwise:

- `npm run smoke:rls` — PostgreSQL tenant isolation and append-only checks.
- `npm run smoke:temporal` — Temporal server reachability and namespace.
- `npm run smoke:provider` — one live model call, provider-reported usage and
  versioned cost accounting (requires the provider's env credential, e.g.
  `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`, with the provider
  enabled or `--allow-disabled`).

## Failure evidence

Every displayed error must carry a correlation id. When reporting a defect, include
the error code, correlation id, timestamp, severity, recovery action and the relevant
test id from the edge matrix. Do not paste secrets or private payloads into issues.
