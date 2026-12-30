# Testing Instructions — WEFT

For judges: how to install, run and verify WEFT.

## 1. Clone and install

```bash
git clone https://github.com/BROCKUGANDA/weft.git
cd weft
npm ci
```

Prerequisites: Node.js >= 20, Python >= 3.12. Optional for full deployment: Docker 24+, PostgreSQL 16+ with pgvector, Redis 7+, Temporal 1.24+.

## 2. Verify without external services

```bash
npm run typecheck
npm test
services/agent-runtime/.venv/Scripts/python.exe -m pytest -q   # Windows
# or: services/agent-runtime/.venv/bin/python -m pytest -q      # Linux/macOS
node scripts/verify.mjs
```

`scripts/verify.mjs` runs the offline verification sweep: workspace typecheck/lint/build/tests, Python runtime tests, OpenAPI contract drift, glyph asset drift, TS/Python vocabulary parity, 229-case edge matrix, YAML syntax and Unity structural validation. It skips live-service checks when no stack is running.

## 3. Run the full stack

```bash
make compose-up PROFILE=core
```

Then open the WEFT Studio at `http://localhost:3000` and the core API health route at `http://localhost:4000/api/v1/platform/health`. Full deployment steps: `docs/operations/deployment-guide.md`.

## 4. Demonstration scenario — INCIDENT WEAVE

Sign in with the seeded dev-auth session and open the `INCIDENT WEAVE` mission. Seven simulated agents process a supplied security-incident event stream; every step lands in the trace and approval flow. No destructive containment action is executed. See `docs/submission/devpost-submission.md` for the beat-by-beat walkthrough and `docs/testing/qa-manual.md` for the manual QA suite.

## 5. Unity / PICO spatial client

Requires Unity 6 (`6000.0.32f1`), the PICO Unity SDK and PICO CLI. Follow `docs/operations/emulator-guide.md` exactly: verify SDK, generate scenes, build APK, install into emulator. This step could not be executed in the authoring environment (recorded as SKIP-BLOCKED in `docs/operations/verification-ledger.md`) — no APK is claimed.

## Honest verification status

`docs/operations/verification-ledger.md` is the authoritative dated record. Authoring-environment passes: Node workspace typecheck/unit suites, 139 Python runtime tests, all drift checks, Unity structural validation (not a build), and one live Gemini provider smoke. Not verified at runtime here: Unity compilation, shaders, PICO SDK/emulator, APK build and Docker/Temporal startup.
