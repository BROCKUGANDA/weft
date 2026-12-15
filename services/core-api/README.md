# WEFT Core API

The authoritative control plane for WEFT. NestJS 11, TypeScript, PostgreSQL (with pgvector)
and an in-memory driver for fully local development and tests.

## What it owns

Identity, organizations, workspaces, missions, agents, workflows, connectors, context,
runs, traces, replays, evaluations, policies, approvals, usage, collaboration, audit and
platform health. It does **not** execute AI models or tools — that belongs to
`services/agent-runtime`, `services/connector-runtime` and `services/workflow-engine`.

## Run it

```bash
npm install                       # from the monorepo root
npm run dev -w services/core-api  # http://localhost:4000/api/v1
npm test -w services/core-api     # in-memory driver, no external services
npm run typecheck -w services/core-api
```

With PostgreSQL:

```bash
export DATA_DRIVER=postgres
export DATABASE_URL=postgres://weft:weft_dev_password@localhost:5432/weft
npm run migrate -w services/core-api
npm run dev -w services/core-api
```

For local authentication use `POST /api/v1/auth/sessions` with
`{ "mode": "dev", "email": "operator@example.com" }` and send the returned
`accessToken` as `Authorization: Bearer …`. Production deployments must configure
OIDC through `WEFT_OIDC_ISSUER`, `WEFT_OIDC_AUDIENCE` and `WEFT_JWT_SECRET`.

## Security model

- Global guards, in order: authentication → tenant scope → rate limit.
- Every tenant-owned repository query includes `organization_id`; RLS is a second
  independent layer in `migrations/0003_rls_and_audit.sql`.
- `WeftException` + the global filter produce the canonical error envelope with
  `code`, `severity`, `correlationId`, `occurredAt`, `retryable` and `recovery`.
- Secrets are written through `SecretStore` and never returned by any endpoint;
  only metadata and a fingerprint are exposed.
  The default store is in-memory plaintext (dev/test only; production boot
  logs a loud warning) — configure a vault-backed `SecretStore` for deployed
  environments. Fingerprints are keyed HMACs under `WEFT_JWT_SECRET`.
- Approvals bind to an operation fingerprint; a database trigger prevents changing
  the fingerprint after creation.
- `audit_events` and `workflow_events` are append-only (database triggers).
- The emergency stop rejects new execution requests; cancellation is only reported
  as successful when the workflow engine confirms it.

## Workflow validation

`src/modules/workflows/validator.ts` produces `ValidationReport` using the canonical
codes from `@weft/shared-types`. Every issue points at the `nodeId` or `edgeId` that
the spatial client should highlight. Tests cover cycles, broken references, unconnected
nodes, approval configuration, tool availability, credentials, permissions and depth.

## Endpoint contract

The complete endpoint table lives in `@weft/api-contracts`
(`packages/api-contracts/src/index.ts`) and is generated into `openapi.json`. No
controller may introduce a route outside that table.
