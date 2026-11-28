# Monitoring contract (development)

Prometheus scrapes every service on `/metrics` every 15 seconds. The Grafana
provisioning files in `grafana/` install the Prometheus, Loki and Tempo
datasources and four dashboards:

- `api-latency-errors.json` — request rate, p95 latency, 5xx rate.
- `event-stream-health.json` — delivery lag, connected clients, sequence gaps.
- `run-agent-durations.json` — run/agent/tool durations and queue backlog.
- `cost-token-burn.json` — cost rate, token consumption, budget ratio.

## Metric names the services must export

| Metric | Type | Owner |
| --- | --- | --- |
| `http_request_duration_seconds_bucket` | histogram | all HTTP services |
| `http_requests_total{status}` | counter | all HTTP services |
| `weft_event_delivery_lag_seconds` | gauge | realtime-gateway |
| `weft_events_delivered_total{type}` | counter | realtime-gateway |
| `weft_event_sequence_gap_total{kind}` | counter | gateway / client telemetry |
| `weft_stream_connected_clients` | gauge | realtime-gateway |
| `weft_task_queue_backlog{queue}` | gauge | workflow-engine |
| `weft_approvals_pending_seconds` | gauge | core-api |
| `weft_workflow_run_duration_seconds_bucket` | histogram | workflow-engine |
| `weft_agent_run_duration_seconds_bucket{role}` | histogram | agent-runtime |
| `weft_tool_run_duration_seconds_bucket{tool_id}` | histogram | connector-runtime |
| `weft_cost_usd_total{provider}` | counter | core-api / agent-runtime |
| `weft_tokens_total{model,kind}` | counter | agent-runtime |
| `weft_budget_consumed_ratio` | gauge | core-api |

These names are a contract for the service workstreams, not proof that the
metrics are currently emitted. Until they exist, the corresponding dashboard
panels are empty and the alerts cannot fire.

## Runbooks

- **WeftApiHighLatency** — check the slow route in the API dashboard, then the
  core-api traces in Tempo. Verify database pool saturation before scaling.
- **WeftApiErrorRate** — inspect the 5xx breakdown by service, then correlate
  with Loki logs for the same correlation id. Never expose secret payloads in
  log searches.
- **WeftEventDeliveryLag** — confirm the gateway is connected to Redis, check
  fan-out metrics, then verify clients resume from `lastAcknowledgedSequence`.
- **WeftEventSequenceGap** — treat as a correctness bug: replay from event
  history and verify `isNextSequence` on both sides (see `@weft/event-protocol`).
- **WeftApprovalQueueStalled** — notify a reviewer; do not bypass the approval
  gate or allow an agent to approve its own operation.
- **WeftBudgetWarning / WeftBudgetBurnRate** — verify the usage record and
  pricing config version; apply the emergency stop through the policy endpoint
  if the run exceeds its authorized budget.

## Verification status

YAML and JSON files are syntactically validated by `node scripts/verify.mjs`
(when a YAML parser is available locally). No Prometheus or Grafana instance
was started on the DevOps machine: dashboards and alert rules are **unverified
against live metrics**.
