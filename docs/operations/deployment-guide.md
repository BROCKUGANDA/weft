# Deployment Guide

## Local development stack

Docker is not available in the environment where this repository was authored, so no
container was started or image built here. The configuration is provided for a machine
with Docker 24+:

```bash
cp infrastructure/docker/.env.example infrastructure/docker/.env
node scripts/dev-up.mjs core          # API + PostgreSQL + Redis
bash infrastructure/database/migrate.sh
node scripts/seed-dev.mjs
node scripts/dev-up.mjs full          # all services + Temporal + monitoring
```

Profiles: default (data services), `core`, `full`, `observability`. Ports: API 4000,
gateway 4001, Studio 3000, Python runtime 8000, worker 4002, connector runtime 4003,
evaluation 4004, PostgreSQL 5432, Redis 6379, Temporal 7233/7234, Temporal UI 8233,
Grafana 3001, Prometheus 9090.

## Production topology

- **Control plane**: NestJS API replicas behind a TLS ingress; OIDC provider for
  identity; `DATA_DRIVER=postgres`; all tenant tables under RLS.
- **Execution plane**: Temporal cluster with task queues `weft-workflow`, `weft-agent`,
  `weft-tool`, `weft-evaluation`; workers run the workflow engine and the Python agent
  runtime; connector-runtime is isolated with restricted egress.
- **Realtime**: WebSocket gateway behind the ingress; sticky sessions are not required
  because resume uses the event store rather than in-memory per-socket history.
- **Storage**: PostgreSQL + pgvector for relational data and embeddings; S3-compatible
  object storage for redacted payloads; Redis for rate limits and presence.
- **Observability**: OpenTelemetry collector → Prometheus/Tempo/Loki, Grafana
  dashboards, Sentry-compatible error reporting hook.
- **Secrets**: environment variables locally; an external secret manager in production.
  See `infrastructure/secrets/README.md`.

## Configuration that must be set in production

`WEFT_JWT_SECRET`, `WEFT_OIDC_ISSUER`, `WEFT_OIDC_AUDIENCE`, `DATA_DRIVER=postgres`,
`DATABASE_URL`, `WEFT_REDIS_URL`, `TEMPORAL_ADDRESS`, `AGENT_RUNTIME_URL`,
`REALTIME_GATEWAY_URL`, object-storage credentials, provider API keys in the secret
manager. The pricing file must be replaced with a current, sourced configuration.

## Release checklist

`infrastructure/deployment/release-checklist.md` covers tests, SBOM, image signing,
migration verification, emergency-stop drill, rollback plan, APK build and evidence
capture. The APK job requires a self-hosted runner labelled `pico` with Unity 6, the
verified PICO SDK and the PICO CLI; CI does not fake a Unity build.

## Verification status

YAML/JSON parsing and drift checks pass locally. The opt-in smoke harnesses
(`npm run smoke:rls`, `npm run smoke:temporal`, `npm run smoke:provider`) are
provided and SKIP cleanly when their dependencies are absent; they require a
provisioned PostgreSQL, Temporal and provider credentials respectively. No container,
database, Temporal cluster or Kubernetes cluster was contacted during authoring;
all deployment steps remain to be executed in a provisioned environment.
