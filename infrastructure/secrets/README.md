# Secrets model

**No secret value is stored in this repository.** Every configuration file uses
placeholders; local development uses environment variables with non-secret
defaults, production uses an external secret manager.

## Which values are secrets

| Variable | Used by | Local default | Production source |
| --- | --- | --- | --- |
| `POSTGRES_PASSWORD` | PostgreSQL, all services via `DATABASE_URL` | `weft_dev_password` (dev only) | Vault / cloud secret manager |
| `MINIO_ROOT_PASSWORD` | MinIO | `weft_dev_password` (dev only) | Vault / cloud secret manager |
| `GRAFANA_ADMIN_PASSWORD` | Grafana | `weft_dev_admin` (dev only) | Vault / cloud secret manager |
| `DATABASE_URL` | core-api, agent-runtime, evaluation-service | composed from dev values | injected full connection string |
| `REDIS_URL` | core-api, gateway, connector-runtime | local, no auth | injected if ACLs enabled |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | agent-runtime model providers | empty (disabled) | external manager, per tenant |
| `OIDC_CLIENT_SECRET` | core-api session exchange | empty (dev bypass only) | external manager |
| `GITHUB_TOKEN`, `SLACK_TOKEN`, connector credentials | connector-runtime | empty | external manager, scoped per connector |
| SMTP / webhook credentials | Alertmanager | mounted file paths only | `*_file` secrets |
| `WEFT_DEV_TOKEN` | `scripts/seed-dev.mjs` | empty | never used in production |

Non-secret configuration (ports, hostnames, task queue names, feature flags,
log levels, public URLs) belongs in `infrastructure/docker/.env.example`,
`.github/workflows/*` variables or the Kubernetes ConfigMap.

## Local model

1. Copy `infrastructure/docker/.env.example` to `infrastructure/docker/.env`.
2. Copy `infrastructure/secrets/.env.example` to
   `infrastructure/secrets/.env.local` and fill only the provider keys you need
   for local experiments. Neither file is committed.
3. Export the variables you need before starting Compose, or pass them through
   `docker compose --env-file`. Provider keys with empty values simply disable
   those providers — no service invents a credential.
4. Never place a credential in a SQL seed, a Glyph asset, a dashboard JSON, a
   workflow definition or an event envelope payload.

## Production model

- Secrets live in HashiCorp Vault (see `vault.example.yml`) or the cloud
  provider's secret manager. Kubernetes workloads read them through the
  External Secrets Operator or a CSI secret mount; the committed
  `secret-template.yaml` contains **placeholders only**.
- Mount file-based secrets for Alertmanager (`smtp_auth_password_file`) and any
  tool that requires a key file. Prefer file mounts over environment variables
  where the consumer supports them, since environment variables can leak into
  crash dumps and child processes.
- CI uses GitHub Actions secrets (`secrets.GITHUB_TOKEN`, registry credentials).
  The CI workflow never prints secret values and never writes them into an
  artifact.
- Secrets are never logged. The event protocol explicitly forbids inlining
  payload bodies; credentials must not appear in `meta` either.

## Rotation procedure

1. **Announce** the rotation window and identify all consumers of the value
   (Compose env, Kubernetes secret, CI secret, provider config).
2. **Create the new secret** in the manager with a new version. Keep the old
   version active; do not delete it yet.
3. **Update references** — for Vault, bump the secret version in the
   ExternalSecret / deployment annotation and trigger a rollout; for CI, update
   the GitHub Actions secret; for local development, edit the ignored `.env`.
4. **Restart consumers** so they re-read the secret. For database credentials,
   rotate the role password and restart services in dependency order
   (PostgreSQL first, then core-api/runtime/gateway).
5. **Verify** with a read-only health check (`/api/v1/platform/health`) and by
   confirming that no old secret is referenced in the logs.
6. **Revoke the old version** after the verification window. For connector
   credentials, use the `/connectors/{connectorId}/rotate` endpoint so the
   credential metadata and audit trail stay aligned.
7. **Record** the rotation in the audit trail with the correlation id; do not
   record the secret itself.

Emergency rotation (suspected leak): trigger the org policy emergency stop,
revoke the credential immediately, then follow steps 2–7. Never attempt to
"clean up" a leaked secret by editing history alone — revoke first.

## Verification status

This model is documentation. No secret manager was configured or contacted on
the DevOps machine, and no real credential appears anywhere in the repository.
