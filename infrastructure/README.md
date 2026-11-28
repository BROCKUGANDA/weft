# WEFT infrastructure

This directory owns the local development stack, CI/deployment configuration,
secret handling, database migration tooling, Temporal setup, monitoring and
Docker/Kubernetes build definitions. It never modifies service source code.

## Service and port inventory

| Component | Type | Host port | Notes |
| --- | --- | --- | --- |
| `services/core-api` | NestJS HTTP API | 4000 | Authoritative control plane; `/api/v1/platform/health` |
| `services/realtime-gateway` | WebSocket fan-out | 4001 | Stream path `/api/v1/stream` from `@weft/event-protocol` |
| `workflow-engine` | Temporal worker | (4002 optional) | No required HTTP surface; healthcheck disabled |
| `services/connector-runtime` | Tool sandbox | 4003 | Executes only policy-approved operations |
| `services/evaluation-service` | Evaluation | 4004 | Suites, adversarial cases, comparisons |
| `services/agent-runtime` | Python FastAPI | 8000 | Model/context/tool execution |
| `apps/weft-studio` | Next.js | 3000 | Companion console |
| `apps/weft-spatial` | Unity 6 build | n/a | No container; PICO toolchain required for APK |
| PostgreSQL 16 + pgvector | database | 5432 | Named volume `postgres-data` |
| Redis 7 | cache / presence | 6379 | AOF enabled |
| Temporal | gRPC / HTTP | 7233 / 7234 | Server (`full` profile) |
| Temporal UI | web | 8233 | `full` profile |
| MinIO | object storage / console | 9000 / 9001 | `full` profile |
| Prometheus | metrics | 9090 | `observability` and `full` |
| Alertmanager | alerts | 9093 | `observability` and `full` |
| Grafana | dashboards | 3001 | `observability` and `full` |
| OTel collector | OTLP gRPC / HTTP | 4317 / 4318 | Also exposes 8889 for Prometheus |
| Loki | logs | 3100 | `observability` and `full` |
| Tempo | traces | 3200 | `observability` and `full` |

All paths, ports and queue names are configuration; none of them is a new
contract identifier.

## Bringing the stack up

```bash
cp infrastructure/docker/.env.example infrastructure/docker/.env
cp infrastructure/secrets/.env.example infrastructure/secrets/.env.local

node scripts/dev-up.mjs core                     # minimum: API + DB + Redis
node scripts/dev-up.mjs full                     # everything (and monitoring)
node scripts/dev-up.mjs observability            # monitoring + data services
node scripts/dev-up.mjs core,observability       # multiple profiles at once

bash infrastructure/database/migrate.sh          # apply core-api migrations
node scripts/seed-dev.mjs                        # dev org/workspace/agents via API
node scripts/dev-down.mjs                        # stop; volumes preserved
node scripts/dev-down.mjs -- -v                  # stop and delete volumes
```

Equivalent Make targets: `make compose-up PROFILE=core`, `make compose-down`,
`make logs`, `make migrate`, `make seed`.

`docker/docker-compose.override.yml` is loaded automatically by the wrappers.
It bind-mounts workspace sources and switches Node services to their `dev`
script and Python services to reload mode. The base compose file alone is the
production-shaped configuration; the override is developer-only.

Compose services are grouped by profile:

- no profile — PostgreSQL and Redis (always started);
- `--profile core` — adds `core-api`;
- `--profile full` — adds every service, Temporal, MinIO and monitoring;
- `--profile observability` — adds Prometheus, Alertmanager, Grafana, OTel
  collector, Loki and Tempo.

Dockerfiles are generic and build from the repository root:

```bash
docker build -f infrastructure/docker/Dockerfile.node-service \
  --build-arg SERVICE_PATH=services/core-api --build-arg SERVICE_PORT=4000 \
  -t weft/core-api:dev .
```

Both are multi-stage, non-root (uid 10001), include liveness healthchecks and
use layered caching. The Python image builds a venv in a separate stage; the
Node image installs production dependencies with `npm ci --omit=dev` and runs
on Node 22 with TypeScript stripping enabled, because the workspace packages
export `.ts` sources.

## Other subsystems

- `database/` — migration runner (`migrate.sh`), idempotent ordering via
  `schema_migrations`, and development SQL seed with the 12 canonical agent
  role templates, 10 mission templates and a connector catalog. See
  `database/README.md`.
- `temporal/` — standalone Temporal Compose file, namespace setup and the
  task-queue routing contract (`weft-workflow`, `weft-agent`, `weft-tool`,
  `weft-evaluation`).
- `monitoring/` — Prometheus scrape config plus alerts for API latency,
  event delivery lag, queue backlog, error rate and budget burn; Grafana
  provisioning with four dashboards; Alertmanager and OTel collector config.
- `secrets/` — environment-based local model, external-manager production
  model, rotation procedure and `vault.example.yml`. No secret values are
  committed.
- `deployment/` — generic Dockerfile notes, plain Kubernetes manifests
  (namespace, ConfigMap, Secret template, three Deployments, Services, Ingress,
  HPAs) and `release-checklist.md`.

## `make verify`

`node scripts/verify.mjs` (or `make verify`) runs:

1. `npm run typecheck` for all Node workspaces — SKIP if dependencies are not installed.
2. `npm test` — SKIP if no workspace declares a test script.
3. `check-openapi.mjs` — regenerates the contract in a temp copy and FAILS on any drift from the committed `openapi.json`.
4. `check-glyphs.mjs` — regenerates glyph assets in a temp copy and FAILS on any drift.
5. `check-edge-matrix.mjs` — counts ≥210 cases with unique ids; SKIPs if the document has not been created yet (CI uses `--strict` and fails).
6. `check-yaml.mjs` — parses all `infrastructure/` and `.github/` YAML files with PyYAML; SKIPs if Python/PyYAML is unavailable.
7. `check-unity-structure.mjs` — structural validation and lightweight C# lint; SKIPs if the Unity project is absent locally (`--strict` in CI).
8. Live service probe — SKIPs with a clear message when nothing is listening on 4000/4001/5432/6379.

It prints one PASS/FAIL/SKIP line per check, a summary and a final `VERIFY: PASS`
or `VERIFY: FAIL`. Only real failures affect the exit code; contract and glyph
drift are always real failures.

## What is verified, and what is not

**Verified in this environment:** YAML and JSON syntax of the configuration
files (via `scripts/check-yaml.mjs` with the locally installed PyYAML), and the
local `verify.mjs` run reported below in the hand-off notes. The scripts never
write into `packages/`.

**Not verified here:** Docker is not installed on the DevOps machine, so no
image was built and no container, database, Temporal server, Prometheus or
Grafana instance was started. Migration and seed SQL have not been executed
against PostgreSQL. Kubernetes manifests have not been applied to a cluster.
The Unity APK cannot be built in CI: it requires a self-hosted runner with
Unity 6, the PICO Unity SDK and the PICO CLI, enabled via the repository
variable `PICO_RUNNER_CONFIGURED=true`. CI performs Unity **structure
validation only**, never a fake build. No secret manager was contacted.

Treat any capability marked unverified as a known gap until it is exercised in
the target environment and the result is recorded with evidence.
