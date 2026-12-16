# WEFT Verification Ledger

Single source of truth for the 2026-12-15 harden + polish pass. Every row is
backed by executed command output from that phase. Rows are appended, never
edited. A capability is labelled verified only when its row says PASS with the
command that produced it.

- Date started: 2026-12-15
- Baseline commit: `d2bdb174026193bcba2282e0b319b11b1463077e` (branch `master`)
- Machine: Windows (git-bash), repo at `D:/AI AZIMARA(AAA)/WEFT`
- Tool versions at baseline: Node `v26.7.0` / npm `11.19.0` (system, scoop);
  Python `3.13.5` (`services/agent-runtime/.venv/Scripts/python.exe`);
  GNU Make `4.4.1`
- Toolchain installed during Phase 0: Node `v22.14.0` / npm `10.9.2` at
  `D:/WEFT-tools/node22` (zip from nodejs.org, prepended to PATH) because
  baseline failures matched the Node-26-vs-CI-22 contingency in the plan.
- Absent (recorded, not installed silently): Docker Desktop (`docker` not on
  PATH, no `C:\Program Files\Docker`), Unity editor `6000.0.32f1` (required by
  `apps/weft-spatial/ProjectSettings/ProjectVersion.txt`; `C:\Program Files\Unity\Hub\Editor`
  is empty, no Unity Hub exe), PICO CLI (`pico` not on PATH, `PICO_CLI` unset).
  Provisioned Phase 6/7 rows that need these are `SKIP-BLOCKED` until present.
- `GEMINI_API_KEY` was present in the operator environment (length only was
  checked; the value is never recorded here). Operator must rotate it after
  this pass because it transited chat.

## Substitutions recorded (plan "nearest equivalent symbol" rule)

- `package-lock.json`: `rxjs@7.8.2` and `eslint@9.39.5` were placed nested
  under `services/core-api/node_modules/` in the committed lockfile, so the
  hoisted root `@nestjs/common` could not resolve `rxjs/operators` and root
  `@typescript-eslint/utils` could not resolve `eslint`. Both entries were
  moved to root `node_modules/` at identical versions (surgical lockfile edit,
  no version changes). Reinstall verification is the `npm ci (Node 22,
  hoisted lock)` row below.
- Health path for `verify.mjs` liveCheck: discovered as
  `/api/v1/platform/health` (`@Controller('platform')` + `@Get('health')` +
  global prefix `api/v1`), matching the pre-existing fetch in `liveCheck()`.

## Phase 0 — Baseline (2026-12-15)

| Check | Command | Result | Detail |
|---|---|---|---|
| npm ci (Node 26) | `npm ci` | PASS | 774 packages in 7m; repeated `npm warn reify invalid or damaged lockfile` during a first killed attempt, clean run exited 0 |
| typecheck | `npm run typecheck` | FAIL | `services/core-api/src/common/token.service.ts(55,37): error TS2769` — `ignoreExpiration` not in installed jose `JWTVerifyOptions` types. Deferred to Phase 1 step 1 |
| lint | `npm run lint` | FAIL | core-api eslint: `Cannot find module 'eslint'` from root `@typescript-eslint/utils` (nested lock placement, see Substitutions). Deferred to lockfile hoist |
| test (all workspaces) | `npm test` | FAIL | core-api `test/api.e2e.spec.ts` failed to run: `Cannot find module 'rxjs/operators'` from root `@nestjs/common` (nested lock placement). Passing counts in same run: core-api other suite 10 passed, evaluation-service 8, realtime-gateway 8, workflow-engine 26, weft-studio 29 (6 files) |
| python tests | `services/agent-runtime/.venv/Scripts/python.exe -m pytest -q` (cwd `services/agent-runtime`) | PASS | 132 passed, 1 warning (starlette httpx deprecation) |
| build | `npm run build` | FAIL | core-api `tsc` fails with same TS2769 as typecheck; weft-studio Next.js compiled successfully and generated 28 pages in the same run |
| verify (pre-fix) | `node scripts/verify.mjs` | FAIL | FAIL typecheck, FAIL tests; PASS contract/glyphs/edge/yaml/unity; false PASS `live services reachable: postgres` on bare TCP to an unrelated local Postgres listener on 127.0.0.1:5432 — motivating the Phase 0.4 liveCheck fix |
| openapi drift | `node scripts/check-openapi.mjs` | PASS | `openapi.json matches the authoritative endpoint table` |
| glyph drift | `node scripts/check-glyphs.mjs` | PASS | 56 generated glyph assets match committed files |
| yaml syntax | `node scripts/check-yaml.mjs` | PASS | parsed 20 YAML files |
| edge matrix strict | `node scripts/check-edge-matrix.mjs --strict` | PASS | 219 cases, all ids unique |
| unity structure strict | `node scripts/check-unity-structure.mjs --strict` | PASS | structure only (Unity 6 declared, 27 packages, 7 scenes generated, 111 C# files, 0 authored scenes); explicitly NOT an APK build |
| studio e2e | `npm run test:e2e -w apps/weft-studio` | SKIP | Not yet executed in baseline (first attempt blocked by a local shell PATH fault; Playwright chromium browsers are present in the user cache). Must be executed before Phase 5 exit |
| docker | `docker --version`, `docker compose version` | SKIP-BLOCKED | Docker Desktop not installed on this machine |
| unity editor | `ProjectVersion.txt` requires `6000.0.32f1` | SKIP-BLOCKED | No Unity editor installed (empty Hub Editor dir) |
| pico cli | `pico --help` | SKIP-BLOCKED | PICO CLI not installed |

Every FAIL above is enumerated in a later phase: typecheck/build → Phase 1
step 1 (TokenService rewrite); lint/test module resolution → lockfile hoist
(substitution above, verified by the reinstall row appended when Phase 0
completes); studio e2e → Phase 5 step 7 exit gate.

| Check | Command | Result | Detail |
|---|---|---|---|
| npm ci (Node 22, hoisted lock) | `npm ci` (Node v22.14.0, npm 10.9.2, after lockfile hoist) | PASS | 775 packages; `node_modules/rxjs` and `node_modules/eslint` now at root. Took 17m on this disk (D: nearly full; see substitution note) |
| node upgrade | `node --version` | PASS | Local Node 22 upgraded v22.14.0 → v22.24.0 (latest 22 LTS at execution time): `--experimental-strip-types` is default-on there, matching CI `setup-node: 22` test scripts that run `.ts` files directly. Connector suite then passes without flags (13/13) |
| verify.mjs fixes | `node scripts/verify.mjs` steps added | PASS (syntax) | Added `lint`, `python-tests` (SKIP only when venv python absent), `build-core`; `liveCheck()` now PASSes only on HTTP 200 from `/api/v1/platform/health`, else SKIP `port open, HTTP health not 200` |
| junk removal | `git rm probe.mjs "console.log('ERR'"` | PASS | Both tracked junk files removed |

Disk note (2026-12-15): drive D: reached 100% during baseline installs
(1.5–4.7G free of 80G thereafter). Regenerable artifacts within WEFT were
removed (`.next`); no non-WEFT user data was touched. Installs/builds must
stay lean until the operator frees D: space.

## Phase 1 — Backend security defaults + Postgres correctness (2026-12-15)

Substitutions recorded:

- OIDC auto-org role: the plan said role `member`, but `member` is not a
  canonical `OrgRole` (`owner|admin|operator|reviewer|viewer` in
  `@weft/shared-types`, enforced by the 0001 DB CHECK). Auto-created OIDC
  organizations therefore grant the least-privilege canonical `viewer` role.
- Migration 0004 is auto-discovered by both runners
  (`services/core-api/scripts/migrate.mjs` reads `migrations/*.sql`;
  `infrastructure/database/migrate.sh` finds `*.sql`), so no runner edit was
  needed. `context_chunks` (in the schema map, absent from 0001) is created
  with the same minimal shape as the other new tables.
- Idempotency claim ids follow the plan formula (method/path/key); a claim
  owned by another organization is answered 409, never replayed cross-tenant.

| Check | Command | Result | Detail |
|---|---|---|---|
| core typecheck | `npm run typecheck -w services/core-api` | PASS | After TokenService rewrite (jose 5 `currentDate` instead of nonexistent `ignoreExpiration`). Locally required rebuilding `@weft/shared-types` dist first (stale untracked dist shadowed src types) |
| core jest | `npm test -w services/core-api` | PASS | validator + guards (principal keying, >10,000 eviction) + token-service (fail-closed, round-trip) + api.e2e (incl. cross-tenant == nonexistent workspace, both 404 WEFT-DATA-002 same message) PASS; postgres-store 3 tests SKIP (no `DATABASE_URL`); idempotency 3/3 PASS on isolated rerun (concurrent duplicate executes once, replay verbatim, claim released on handler error) |
| core lint (direct) | `node ../../node_modules/eslint/bin/eslint.js "src/**/*.ts" "test/**/*.ts"` (cwd core-api) | PASS | 0 errors, 13 warnings (pre-existing unused-var warnings). Root `npm run lint` cannot nest under the local Node 22 zip layout (`npm-prefix.js` shim fails with this repo path); direct binary used locally. Fixed during this phase: `require('ioredis')` → static import (was the only error) |
| fail-closed boot | built core-api, `NODE_ENV=production`, no `WEFT_JWT_SECRET` | PENDING-ROW | appended when build completes in this phase |
| fail-closed boot (executed) | `NODE_ENV=production node services/core-api/dist/src/main.js` (no secret) | PASS | Exit 1 before listening; log contains `WEFT_JWT_SECRET is required (min 32 chars)` and no secret value |
| positive boot + health | built core-api with generated secret + `WEFT_DEV_AUTH=true`, `GET /api/v1/platform/health` | PASS | HTTP 200 unauthenticated (`@Public()` health; diagnostics remains admin-only) with `auth.secretConfigured/devAuthEnabled` and `temporal.reachable` fields |

## Phase 2 — Vocabulary & error taxonomy parity (2026-12-15)

| Check | Command | Result | Detail |
|---|---|---|---|
| parity script | `node scripts/check-vocabulary-parity.mjs` | PASS | 37 id prefixes, 31 error codes, 31 HTTP mappings, visual/connectivity enums match TS↔Python |
| parity deliberate break | break one Python prefix (`agt`→`xxx`), rerun, restore | PASS | Script exited 1 naming `ID_PREFIXES: agent TS=agt Python=xxx`; restored file passes again |
| ids test | `node --test --experimental-strip-types packages/shared-types/test/ids.test.ts` | PASS | 5/5: every kind round-trips `makeId`/`isWeftId`/`idKind`; membership `mbr` ≠ memoryRecord `mem`; `fingerprintOperation` deterministic, order-sensitive, matches `node:crypto` SHA-256 (pure-TS implementation in ids.ts, browser-safe) |
| python tests (full) | `services/agent-runtime/.venv/Scripts/python.exe -m pytest -q` | PASS | 132 passed (canonical code remaps: permission-denied → WEFT-PERM-001, tool timeout → WEFT-TOOL-003, graph cycle → WEFT-GRAPH-002) |
| connector tests | `node --test test/executor.test.ts` (connector-runtime) | PASS | 13/13 under Node 22.24 plain (strip-types default-on); output-schema mismatch now WEFT-TOOL-003 |
| connector + workflow typecheck | `npm run typecheck -w @weft/connector-runtime` / `-w @weft/workflow-engine` | PASS | |

## Phase 3 — Wire real execution path (2026-12-15)

Substitutions recorded:

- Tool registry: core has no DB `tool_definitions` writers, so the connector
  registry is built from the connector catalog plus the python runtime's
  definitions served by the new `GET /v1/tools` endpoint. Catalog provider
  tools have no backing handler and fail honestly `WEFT-TOOL-001`.
- `retry_from_checkpoint` uses `runner.start` with checkpoint seed outputs
  (the engine's branch semantics): both runners' `control()` discards the
  branch handle, so core owns finalization of the new run explicitly.
- Temporal mode wires the client runner only: no Temporal worker entry
  exists in the repo and no server is available locally (Docker absent), so
  live Temporal execution remains `SKIP-BLOCKED`; factory logs a loud warn.
- Evaluation CandidateRunner executes candidates through the agent-runtime
  HTTP path directly (the surface `invokeAgent` uses) because a bare
  candidate has no workflow version to run through the workflow runner.
- Approval wakeup: in-memory runner hook persists the approval row and a
  poller bridges row decisions into `decideApproval` (registry stays the
  wakeup, the row is the durable source).
- Service packages now build to `dist` (internal imports rewritten
  `.ts`→`.js`, `exports` types=src/default=dist, register loaders added to
  connector/evaluation tests); core build prebuilds packages+services.

| Check | Command | Result | Detail |
|---|---|---|---|
| full build chain | `npm run build -w services/core-api` | PASS | Prebuilds shared packages + 4 services to dist, then core-api; exit 0 |
| built boot + health | built core-api (dev auth, generated secret), `GET /api/v1/platform/health` | PASS | HTTP 200; realtime `connected` with gateway stats (in-process gateway attached in main.ts) |
| runs wiring spec | `npm test -w services/core-api -- test/runs-wiring.spec.ts` | PASS | Real in-memory runner + adapters + fake runtime port: start → approval pause → tampered fingerprint rejected 403 `WEFT-POLICY-001` → failed; retry_from_checkpoint → NEW run id, parent unchanged; correct approval → agent.started → run.completed |
| connector tests | `npm test -w @weft/connector-runtime` | PASS | 19/19 (ajv validation, abort-on-timeout signal, nested sandbox scan, endpoint egress, https-only, string redaction, required audit sink) |
| workflow tests | `npm test -w @weft/workflow-engine` | PASS | 26/26 before Phase 4 additions |
| evaluation tests | `npm test -w @weft/evaluation-service` | PASS | 8/8 |
| typechecks | connector/evaluation/workflow/gateway/core | PASS | All exit 0 after Phase 3 edits |

## Phase 4 — Python runtime + Temporal + realtime-gateway hardening (2026-12-15)

Substitutions recorded:

- Temporal proof fallback (plan contingency): `@temporalio/testing` was not
  added (its test-server binary download was avoided on a near-full disk).
  Proof instead: `typecheck:temporal` PASS plus shared-executor tests
  (`temporal.test.ts`: per-node checkpoint hook + mid-run policy flip) —
  the Temporal workflow runs the same GraphExecutor/PolicyGuard with
  activity-backed checkpoints and per-step policy snapshots. Live Temporal
  execution remains `SKIP-BLOCKED` (no server; Docker absent).
- Gateway default subscription enforcement: workspace subscriptions require
  membership; run subscriptions require the run to resolve inside the
  principal's organization via the org-filtered store query (a brand-new run
  with no persisted events yet is therefore not yet subscribable).
- `PostgresEventStore` falls back to direct pool queries when the pool has
  no `connect()` (test fakes); real `pg` pools use a client with
  `set_config('app.organization_id')` per operation so RLS applies.

| Check | Command | Result | Detail |
|---|---|---|---|
| gateway tests | `npm test -w @weft/realtime-gateway` | PASS | 14/14: fail-closed no-authenticator, cross-org subscribe denied (WEFT-PERM-001), cross-org publish dropped + counted, workspace replay, ack carries runId, heartbeat terminates silent socket, non-monotonic append throws WEFT-SYNC-001 |
| workflow tests | `npm test -w @weft/workflow-engine` | PASS | 28/28 incl. temporal checkpoint-hook + mid-run policy-flip tests; approval fingerprint mismatch now surfaces WEFT-POLICY-001 |
| temporal typecheck | `npm run typecheck:temporal -w @weft/workflow-engine` | PASS | Temporal workflow compiles with activity-backed checkpoints, fresh policy per step, no AbortSignal in activity payloads |
| python tests (full) | `services/agent-runtime/.venv/Scripts/python.exe -m pytest -q` | PASS | 139 passed: service-token 401/allow, execute-without-fingerprint downgrade to prepare, non-loopback refuse-to-start, retrieval workspace fail-closed branches |
| final typechecks | workflow/core/gateway/connector/evaluation `typecheck` + `typecheck:temporal` | PASS | All exit 0 (event-protocol dist rebuilt for ack `runId`) |

## Phase 5 — Studio polish (2026-12-15)

- New routes `(app)/connectors` and `(app)/context` following the runs-page
  pattern (search, state/kind filters, DataBoundary empty states, pagination).
  Connector rows expand to capabilities + credential metadata (kind/scopes/
  fingerprint only); the Test action surfaces `checked:false` honestly as
  "Not probed". Context rows expand to per-source documents.
- Route boundaries: `(app)/loading|error|not-found` (WEFT-PLATFORM-001 panel
  with correlation digest + Retry) and root `not-found`.
- Fabricated figures removed: CostCompare token total now sums recorded
  `tokens` from case results or renders "Unmeasured"; usage page zero
  `CostMeter` deleted; workflow detail tracks real `version` revisions
  (base = loaded version, server = latest version) for conflict detection.
- A11y: Minimap focusable with arrow-key jump + SSR-safe window-size state;
  WorkflowNodeView drag state in `useRef` (survives re-renders), Enter/Space +
  preventDefault arrows, `aria-pressed`; CommandPalette combobox with
  `aria-activedescendant` + item ids; suggestion/radio/permission controls
  gained explicit labels.
- Glyph safety: unknown glyph renders empty aria-hidden span + one telemetry
  report per name outside development (visible ∅ placeholder kept in dev);
  generator strips script/handler/href markup; `check-glyphs.mjs` asserts
  generated assets contain none of those patterns.
- Tokens single-source: duplicate `src/styles/tokens.css` deleted and no
  longer regenerated; layout `themeColor` derives from
  `@weft/design-tokens` `themes[DEFAULT_THEME].background`.

| Check | Command | Result | Detail |
|---|---|---|---|
| studio typecheck | `npm run typecheck -w @weft/weft-studio` | PASS | Exit 0 after ListSort `accessor` fix on new pages |
| studio tests | `npm test -w @weft/weft-studio` | PASS | 29/29 (glyph unknown-name contract updated to empty-span behavior) |
| glyph drift + safety | `node scripts/check-glyphs.mjs` | PASS | 56 generated assets match committed files; no script/handler/href in generated markup |
| token sync | `node apps/weft-studio/scripts/sync-tokens.mjs` | PASS | Writes only `src/app/tokens.css`; `src/styles/` not recreated |
| studio e2e | `npx playwright test` (apps/weft-studio) | SKIP-BLOCKED | Requires running dev server + seeded backend; re-run at Phase 9 final verify |

## Phase 6 — Provisioned + Gemini (2026-12-15)

- Gemini provider added to `config/providers.yaml` (`enabled: false` in git,
  credential only via `GEMINI_API_KEY`), using the existing
  `openai_compatible` adapter against
  `https://generativelanguage.googleapis.com/v1beta/openai` — no native
  adapter needed. Models confirmed present via the Gemini models-discovery
  API: `gemini-3.8-flash`, `gemini-3.5-flash-lite`.
- Pricing entries added to `config/models.json` from the official pricing
  page (Standard Paid tier, captured 2026-12-15, `verified: true`):
  3.8 Flash $0.75/$3.75 per 1M (scheduled rise to $1.50/$7.50 on 2027-01-01 —
  successor entry required before then); 3.5 Flash-Lite $0.30/$2.50.
- Live provider smoke PASS through the official script (in-memory enable,
  config file unchanged): `gemini/gemini-3.5-flash-lite`, content returned,
  cost computed from pricing config version `2026.11.0` (verified).
- Provisioned smokes: RLS `SKIP` (DATABASE_URL unset), Temporal `SKIP`
  (no server at localhost:7233). Docker is absent on this machine
  (`docker: command not found`, re-verified), so the compose stack,
  migrations, and seed remain `SKIP-BLOCKED` until a Docker host is
  provisioned; the in-memory path is covered by the e2e specs below.
- INCIDENT WEAVE e2e spec (`services/core-api/test/incident-weave.e2e.spec.ts`)
  drives the demo fixture objective through approval-gated completion.
- Root-cause fix: realtime-gateway `server.ts` entry guard used
  `import.meta`, which made every core-api jest suite fail with
  `SyntaxError: Cannot use 'import.meta' outside a module` (including the
  pre-existing runs-wiring spec). Guard now uses an argv suffix check.

| Check | Command | Result | Detail |
|---|---|---|---|
| gemini discovery | Gemini `v1beta/models` with env key | PASS | `gemini-3.8-flash` + `gemini-3.5-flash-lite` present (names/limits only; key never printed) |
| provider smoke | `node scripts/smoke/provider-smoke.mjs --provider gemini --model gemini-3.5-flash-lite --allow-disabled` | PASS | content_chars=4, cost_usd=0.000012, pricing_version=2026.11.0 (verified) |
| python tests (full) | `services/agent-runtime/.venv/Scripts/python.exe -m pytest -q` | PASS | 139 passed with new provider/pricing config |
| incident-weave e2e | `npm test -w @weft/core-api -- incident-weave runs-wiring` | PASS | 3/3: fixture well-formed, approval-gated completion, tampered-fingerprint rejection |
| gateway tests + typecheck | `npm test -w @weft/realtime-gateway`, `typecheck` | PASS | 14/14; typecheck exit 0 after entry-guard fix |
| docker stack | `docker --version` | SKIP-BLOCKED | Docker absent on this host; migrations/seed deferred to a provisioned host |
| rls smoke | `node scripts/smoke/rls-smoke.mjs` | SKIP | DATABASE_URL is not set |
| temporal smoke | `node scripts/smoke/temporal-smoke.mjs` | SKIP | No server at localhost:7233 |

## Phase 7 — Unity + PICO APK (2026-12-15)

- PICO SDK promotion (`com.picoxr.sdk`) remains **BLOCKED**: the SDK is held
  in `weftPendingDependencies` as `file:vendor/picoxr-sdk-RELEASE-TO-CONFIRM.tgz`
  per `apps/weft-spatial/README.md` §3 — no vendor tarball is present, no
  Unity editor is installed (`/c/Program Files/Unity/Hub/Editor/` is empty),
  and promotion requires human verification against
  https://developer.picoxr.com/resources/?platform=unity. Nothing was faked.
- First-open setup menus already exist (`Weft/Setup/*` in
  `WeftProjectSetup.cs`, including `Verify PICO SDK`); scenes are generated
  by `SceneBuilder` on first open by design (no authored `.unity` YAML is
  committed). `Packages/packages-lock.json` cannot be generated without the
  editor — **SKIP-BLOCKED** until a Unity 6 editor is provisioned.
- APK compile loop **SKIP-BLOCKED**: no Unity editor and no `dotnet`/`csc`
  on this host, so neither the editor build nor a standalone C# compile is
  possible here. EditMode/PlayMode tests and emulator evidence likewise
  require the editor (**SKIP-BLOCKED**); the offline structural check below
  is the available evidence.
- Code polish landed:
  - Glyph dedupe: the committed `Assets/Art/glyphs/**` mirror (55 SVGs,
    byte-identical to the streaming copy, referenced by no runtime code)
    was deleted; `WeftGlyphImporterWindow` now syncs only
    `Assets/StreamingAssets/glyphs/**`. Stale path references in
    `GlyphSprite.cs` docs and the spatial README were corrected. (The
    opt-in PNG bake still targets `Assets/Art/glyphs/baked/` as generated
    editor output.)
  - PICO CLI is now real: `FindPicoCli()` resolves `WEFT_PICO_CLI` or
    `pico` on PATH (probed like the existing adb lookup);
    `PicoCliInvocation()` logs a plain not-found error and runs nothing
    when absent, otherwise runs `pico build --platform android` with all
    output captured to `Library/Logs/Weft/build.log`. The menu label stays
    RELEASE-TO-CONFIRM until a verified run is recorded.
  - Token importer paths verified against the canonical
    `packages/design-tokens/src/tokens.json`; runtime `Debug.Log` sites are
    confined to the prefixed `[boot]` diagnostic sink and failure paths.

| Check | Command | Result | Detail |
|---|---|---|---|
| unity structure | `node scripts/check-unity-structure.mjs` | PASS | Unity 6 declared; 27 packages; 7 scenes via SceneBuilder; 111 C# files; explicitly not an APK build |
| pico sdk promotion | manifest `weftPendingDependencies` vs vendor/editor presence | SKIP-BLOCKED | No vendor tarball, no Unity editor; human verification required (§3) |
| packages lockfile | `apps/weft-spatial/Packages/packages-lock.json` | SKIP-BLOCKED | Generated only by a Unity editor first open |
| apk build | `Weft/Build/Build APK` (editor) | SKIP-BLOCKED | No Unity editor / dotnet / csc on this host |
| unity tests + emulator | EditMode/PlayMode + PICO emulator | SKIP-BLOCKED | Require Unity editor and emulator; neither present |

## Phase 8 — CI/release hardening (2026-12-15)

- `scripts/verify.mjs --strict` (or `VERIFY_STRICT=1`): every SKIP becomes a
  failure except the live-services probe (`tolerableSkip`), which the new
  provisioned-smoke CI job covers explicitly. Strict mode forwards
  `--strict` to the edge-matrix check. The vocabulary-parity step was
  already wired into the sweep (Phase 2).
- `ci.yml` gained three jobs: `vocabulary-parity`, `studio` (typecheck +
  tests for `@weft/weft-studio`), and `provisioned-smoke` (pgvector Postgres
  + `temporalio/auto-setup:1.24.2` services mirroring
  `infrastructure/docker/docker-compose.yml`; applies migrations via
  `migrate.sh`, then runs the RLS smoke and the Temporal smoke with a
  readiness retry loop). Existing python/security/docker jobs unchanged.
- Edge-case matrix updated to v1.1.0: 10 new cases (EC-SEC-023/024/025,
  EC-EXE-026/027, EC-CON-019, EC-WEB-019/020, EC-MIS-019, EC-AGT-021)
  covering behaviors landed in Phases 1–7, each citing a real evidence file.
- `release.yml`: published images are now signed keylessly with cosign
  (`id-token: write`, sign by `:vX.Y.Z` tag after push); a new `sbom` job
  generates an SPDX JSON SBOM (`anchore/sbom-action`) attached to the
  GitHub release; the studio image (`infrastructure/docker/Dockerfile.studio`,
  `next start` runtime — the generic node-service image cannot serve Next.js)
  is built, pushed, and signed alongside the services.
- Unity contradiction guard in `check-unity-structure.mjs`: fails when
  `apps/weft-spatial/README.md` affirmatively claims a committed lockfile
  (absent), an integrated/promoted PICO SDK (RELEASE-TO-CONFIRM pending), or a
  successful APK build (no APK present), or committed authored scenes
  (SceneBuilder-generated). Negated/blocked lines are exempt. Verified both
  directions: injected contradictory lines fail with 2 issues; restored
  README passes.

| Check | Command | Result | Detail |
|---|---|---|---|
| verify strict mode | `node scripts/verify.mjs --strict` (logic inspection + summary path) | PASS | SKIP→FAIL except tolerable live probe; edge-matrix receives `--strict` (full sweep runs at Phase 9) |
| workflow YAML | venv PyYAML `safe_load` on ci.yml/release.yml/compose | PASS | All three parse |
| edge matrix strict | `node scripts/check-edge-matrix.mjs --strict` | PASS | 229 cases, all ids unique |
| vocabulary parity | `node scripts/check-vocabulary-parity.mjs` | PASS | 37 prefixes, 31 error codes, 31 HTTP mappings match |
| unity contradiction guard | inject 2 false claims → FAIL (2 issues); restore → PASS | PASS | Both directions observed |
| docker workflows | `workflowlint` n/a locally | SKIP-BLOCKED | No Docker/actionlint on this host; first execution is the GitHub run |
| ci.yml jobs present | grep job keys | PASS | python-tests, security, vocabulary-parity, studio, docker-build, provisioned-smoke |
| release.yml signing/sbom/studio | grep `cosign sign`, `sbom-action`, `Dockerfile.studio` | PASS | All three wired; SBOM attached to release assets |

## Phase 9 — Truth reconciliation (2026-12-15)

- Stale verification docs rewritten to defer to this ledger: the
  "Not executed / no shell" honesty block in `docs/README.md` (commands have
  since been executed and recorded here), the QA-manual sweep description
  (vocabulary step, strict semantics, CI job list, provider-smoke credentials),
  edge-matrix case counts (219 → 229, per-category table corrected) in
  `docs/README.md`, `docs/testing/qa-manual.md` and
  `docs/product/requirements.md`, and the devpost honesty statement (stale
  test counts and the now-false "live providers not called" claim replaced
  with ledger-backed facts). A release checklist was added
  (`docs/operations/release-checklist.md`).
- Studio Playwright e2e is now green (10/10) after fixing, in order:
  production-server webServer config (dev on-demand compiles stalled every
  routed spec), hydration-race credential leak in the sign-in/register forms
  (forms now inert until mounted), locator strict-mode collisions with shell
  chrome (exact matches), an agent-editor crash when versions were still
  loading (page now gates on both queries; editor seeds via safeParse), and
  the connectivity banner never showing the fixture label (client clobbered
  `fixture` state with `connected`; mock now sends
  `Access-Control-Expose-Headers` so cross-origin fetch can read
  `X-Weft-Fixture`).
- Final sweep exposed and fixed two more defects: `verify.mjs` spawned the
  venv python unquoted through a shell (paths with spaces broke), and
  `realtime-gateway/src/gateway.ts` mixed `.ts` import specifiers that broke
  the core-api build (TS5097); both fixed and re-verified in-sweep.
- Secret sweep over tracked files: clean. Only hits are a fake RSA block in a
  security test fixture, `REPLACE_WITH_*` placeholders in the Kubernetes
  secret template, and the forbidden-dev-secret denylist constant in
  `token.service.ts`. No `AIza…` key material anywhere in git; every
  non-simulation provider ships `enabled: false`.

| Check | Command | Result | Detail |
|---|---|---|---|
| final verify (normal) | `node scripts/verify.mjs` | FAIL → fixed | First run exposed python-spawn quoting + gateway TS5097 defects (8 passed, 2 failed, 2 skipped); both fixed and re-verified green in the strict run below |
| final verify (strict) | `node scripts/verify.mjs --strict` (venv python on PATH) | PASS | 11 passed, 0 failed, 1 tolerated skip (live services); yaml PASS (20 files) once PATH uses Windows-style entries |
| studio e2e | `npx playwright test` (apps/weft-studio, prod server) | PASS | 10/10 specs; see Phase 9 notes for the five root causes fixed en route |
| secret sweep | `git grep` key-shaped patterns over tracked files | PASS | Only fixtures/placeholders/denylist constant; zero `AIza…` hits |

### Per-subsystem final state

| Subsystem | State | Evidence |
|---|---|---|
| shared-types + validation-schemas (vocabulary) | PASS | ids tests; parity check (37 prefixes, 31 error codes, 31 HTTP mappings) |
| core-api (auth, tenancy, idempotency, runs wiring) | PASS | jest incl. runs-wiring + incident-weave e2e; `build-core` PASS |
| agent-runtime (Python) | PASS | pytest 139/139; service-token/retrieval fail-closed branches |
| workflow-engine + Temporal workflow | PASS (tests) / SKIP-BLOCKED (live server) | 28 tests incl. checkpoint/policy-flip; no Temporal server or Docker on this host |
| realtime-gateway | PASS | 14/14 node tests; fail-closed principal enforcement |
| connector-runtime + evaluation-service | PASS | Workspace test suites in final sweep |
| WEFT Studio (web console) | PASS | typecheck, 29 unit tests, Playwright e2e 10/10 (production server, fixture API) |
| glyphs + design tokens | PASS | 56 assets match; inert-markup assertion; single tokens.css |
| Gemini provider (live) | PASS | Official provider-smoke script: content + verified pricing cost |
| weft-spatial (Unity/PICO) | STRUCTURE PASS / SKIP-BLOCKED (build) | `check-unity-structure` PASS incl. contradiction guard; no editor, SDK tarball, emulator or `packages-lock.json` on this host |
| Docker/provisioned stack | SKIP-BLOCKED (local) / defined (CI) | No Docker here; CI `provisioned-smoke` job applies migrations + RLS/Temporal smokes on GitHub runners |
| CI/release workflows | PASS (static) | YAML parses; jobs present; cosign/SBOM/studio-image wired — first GitHub execution still pending |

## Post-plan deployment — public GitHub + Hetzner (2026-12-16)

- Public repository: https://github.com/BROCKUGANDA/weft (created empty via
  API, `master` pushed; subsequent fixes pushed same day).
- Deployed to the shared Hetzner host `hetzner-hermes` (135.181.83.101,
  Coolify) as compose project `weft` (`compose.prod.yml`): postgres +
  redis (internal only), core-api (Postgres driver, migrations 0001–0004
  applied), agent-runtime (service-token auth), realtime-gateway
  (deny-all principals), studio (production build with public API base
  baked in). Public edge is the host's Coolify Traefik via `traefik.*`
  labels on the `coolify` network.
- DNS (Cloudflare zone `aiazimara.com`): `weft` + `api` A records →
  135.181.83.101, DNS-only. Proxied was tried first; Cloudflare's proxy
  returns 403 for `/.well-known/acme-challenge/*`, breaking Let's Encrypt
  HTTP-01 (error 526) — DNS-only lets Traefik issue and renew directly.
- Auth is dark by configuration: no dev-auth, OIDC issuer placeholder
  (`auth.aiazimara.com`, not provisioned), so sign-in fails closed until a
  real IdP is wired (see deployment guide).
- Docker build defects found and fixed en route (all pushed): devDeps
  skipped under `NODE_ENV=production` in build stages (typescript
  missing); workspace `dist/` absent in fresh clones; Windows-generated
  lockfile missing the linux-x64 lightningcss binary; node-service build
  stage compiling the Next.js studio; per-service start commands
  (`dist/src/main.js`); agent-runtime config dir env for installed
  layout; `postgres`/`redis` DNS aliases colliding with Coolify's own
  services on the shared network (now container-name hosts).
- Postgres password rotated once after a config dump printed it; the
  replacement lives only in the host `.env`.

| Check | Command | Result | Detail |
|---|---|---|---|
| public studio | `curl -I https://weft.aiazimara.com/` | PASS | HTTP 200, valid Let's Encrypt cert |
| public api health | `curl https://api.aiazimara.com/api/v1/platform/health` | PASS | 200; database postgres connected; auth dark (`devAuthEnabled:false`) |
| sign-in page serves | `curl -I https://weft.aiazimara.com/signin` | PASS | 200 (submit fails closed until OIDC is configured) |
| containers | `docker compose ps` on host | PASS | postgres/redis/core-api/agent-runtime/gateway/studio up (core-api + studio healthy) |
| live dev sign-in flow | curl POST /auth/sessions → /auth/me → workspaces → INCIDENT WEAVE run → approve → resume | PASS | 201/200s; run completed seq 1–29 continuous (rehydrated after restart) |

## Post-plan product additions — billing/trial, favicon, license (2026-12-16)

- **Trial + monetization**: new `billing` contract group and module.
  `billing_accounts` (migration 0007, tenant RLS) holds plan/status/trial
  end/period end. A 7-day trial is created lazily (`WEFT_TRIAL_DAYS`,
  `WEFT_TRIAL_MINUTES` for short demos). After expiry the
  `BillingAccessGuard` makes the organization read-only (mutations blocked
  with WEFT-POLICY-001, reads and /billing stay usable) until an owner
  upgrades. Checkout/verify use Paystack exclusively through
  `PAYSTACK_SECRET_KEY`; without it checkout returns 503
  WEFT-PLATFORM-001 and the UI says payments are unconfigured rather than
  faking a purchase. Verification re-checks the amount with the provider
  before activating a 30-day Pro plan.
- Studio `/billing` page (trial countdown, access state, plan card,
  upgrade, Paystack callback verification) linked from the Govern nav.
- **Favicon**: `apps/weft-studio/src/app/icon.svg` from the original brand
  emblem (served at `/icon.svg`, 200).
- **License**: root LICENSE replaced with standard MIT (was a custom
  "WEFT Original Work License (MIT-style)" that GitHub cannot detect in
  the About section); `package.json` license set to MIT.
- **GitHub APK release**: still SKIP-BLOCKED. The Unity/PICO APK requires
  a Unity 6 editor, the PICO SDK and the vendor toolchain, none present
  on this host; no APK exists in the repository and none was fabricated.

| Check | Command | Result | Detail |
|---|---|---|---|
| billing spec | `npm test -w @weft/core-api -- billing` | PASS | 4/4: lazy 7-day trial, honest 503 checkout, expiry read-only, verified activation |
| full core suite | `npm test -w @weft/core-api` | PASS | 8 suites (34 passed, 3 skipped), includes the global-guard change |
| studio checks | `typecheck` + `npm test -w @weft/weft-studio` | PASS | Typecheck exit 0; 29/29 unit tests |
| openapi drift | `node scripts/check-openapi.mjs` | PASS | Regenerated (88 paths, 111 operations) and matches the endpoint table |
| live billing (public) | `GET /billing`, `POST /billing/checkout` with dev-auth token | PASS | 200 trialing 7 days access=true provider=unconfigured; checkout 503 WEFT-PLATFORM-001 |
| studio billing + icon | `curl` loopback 3102 | PASS | `/billing` 200, `/icon.svg` 200 after redeploy |
| APK release asset | Unity build on a PICO-capable machine | SKIP-BLOCKED | No Unity editor/PICO SDK here; not fabricated |

## Post-plan hardening — first live Postgres exercises (2026-12-16)

Enabling dev-auth for live testing exercised Postgres write paths the
gated test suites had never run. Defects found and fixed (each verified
live against `api.aiazimara.com`):

- Global tables (`users`, `organizations`, `tool_definitions`) were
  written with `organization_id`/`data` columns that do not exist
  physically; reads scoped by tenant hit the same phantom column.
  Store now writes scalar-only and unscoped for global tables.
- `patch()` hardcoded the org placeholder to `$2` regardless of SET
  count (bind-parameter mismatch on multi-column patches).
- 23 phantom scalar columns in `schema-map.ts` (not in the physical
  schema) broke inserts; removed in favor of the `data` JSONB
  (migrations 0005/0006 cover the audit FK and global-table columns).
- NOT NULL JSONB columns missing from scalars: `agent_versions.config`,
  `mission_versions.spec/content_hash`, `tool_versions` schemas,
  `approvals.operation`, node/annotation `position`,
  `workflow_checkpoints.run_id`, chunk `content/workspace_id`,
  credential `connector_id/secret_ref` — all now persisted.
- `/auth/me` memberships used a core-local flat shape; aligned to the
  shared nested-organization contract (studio showed NO ORGANIZATIONS).
- Studio `apiPage` double-unwrapped the canonical `paged()` envelope
  (bare arrays crashed pages reading `data?.data.length`); e2e mock
  now emits the canonical single-level shape.
- Runs left `waiting_for_approval` across a core-api restart could not
  resume (in-memory runner registry is process-local). Resume now
  rehydrates from the latest durable checkpoint under the same run id,
  continuing event sequences past existing events; failures surface
  instead of masking as "unknown run".
- Docker build stage defects (devDeps skipped under
  `NODE_ENV=production`, missing workspace `dist/`, Windows-lockfile
  lightningcss binary, node-service building the Next app, studio
  start-command paths, `NEXT_PUBLIC_WEFT_API_BASE` ARG scoping,
  agent-runtime config-dir env, `postgres`/`redis` alias collision
  with Coolify on the shared network).
- Live verification after fixes: dev sign-in 201 → `/auth/me` 200 →
  workspace create/list → INCIDENT WEAVE workflow publish → simulation
  run → fingerprint approval → resume → `completed` with continuous
  event sequence (agent node itself failed in simulation; run
  completed via gate + handler).
