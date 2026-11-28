# Temporal namespaces

WEFT uses one namespace for application workflows and a separate namespace for
evaluation runs so that retention and access control can differ. Development
uses the built-in `default` namespace as a fallback.

| Namespace | Retention | Purpose |
| --- | --- | --- |
| `default` | 1 day | Built-in namespace; local experiments only |
| `weft` | 30 days | Application workflow runs (mission → workflow → agents → tools) |
| `weft-eval` | 7 days | Evaluation suites and adversarial comparisons |

> Retention values are development defaults. Production retentions must come
> from the deployment's policy configuration, not from this file.

## Create namespaces (main Compose stack)

```bash
docker compose -f infrastructure/docker/docker-compose.yml --profile full exec -T temporal \
  temporal operator namespace create weft --retention 30d

docker compose -f infrastructure/docker/docker-compose.yml --profile full exec -T temporal \
  temporal operator namespace create weft-eval --retention 7d

docker compose -f infrastructure/docker/docker-compose.yml --profile full exec -T temporal \
  temporal operator namespace list
```

With the standalone stack (worker tooling container included):

```bash
docker compose -f infrastructure/temporal/docker-compose.temporal.yml run --rm temporal-cli \
  temporal operator namespace create weft --retention 30d
```

## Environment variables consumed by services

- `TEMPORAL_ADDRESS` — `temporal:7233` inside Compose, or the Cloud endpoint in production.
- `TEMPORAL_NAMESPACE` — defaults to `default` locally; set to `weft` for application runs.
- `TEMPORAL_TASK_QUEUE_WORKFLOW` — defaults to `weft-workflow` (see `task-queue.md`).

## Verification status

These commands are documentation only. No Temporal server was started in this
environment (Docker is unavailable), so namespace creation has not been run.
