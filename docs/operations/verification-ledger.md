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
