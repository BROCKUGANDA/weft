# Temporal task queues and routing rules

Task queue names are part of the deployment contract: a workflow scheduled on
one queue is invisible to a worker polling another. The names below are the
canonical local defaults and are exposed as environment variables in
`infrastructure/docker/.env.example` and the Kubernetes ConfigMap.

| Queue | Owner service | Work it carries | Default env var |
| --- | --- | --- | --- |
| `weft-workflow` | `services/workflow-engine` | Top-level mission/workflow orchestration workflows and their node-scheduling activities | `TEMPORAL_TASK_QUEUE_WORKFLOW` |
| `weft-agent` | `services/agent-runtime` | Agent execution activities: model call, context retrieval, output validation | `TEMPORAL_TASK_QUEUE_AGENT` |
| `weft-tool` | `services/connector-runtime` | Tool invocation activities, including retries and sandbox boundary checks | `TEMPORAL_TASK_QUEUE_TOOL` |
| `weft-evaluation` | `services/evaluation-service` | Evaluation runs, adversarial cases and candidate comparisons | `TEMPORAL_TASK_QUEUE_EVALUATION` |

## Routing rules

1. **Workflow tasks always go to `weft-workflow`.** The API starts runs there.
   Workflow code must not poll other queues.
2. **Activities are routed by effect, not by service convenience:**
   - an activity that calls a model or reads authorized context → `weft-agent`;
   - an activity that invokes a connector/tool → `weft-tool`;
   - an activity that scores a candidate → `weft-evaluation`.
3. **The orchestrator never executes tools directly.** It schedules a
   `weft-tool` activity and waits for the recorded result. This preserves the
   rule that the client only displays tool outputs the backend actually
   recorded.
4. **Governance stays on the orchestration path.** Approval gates are workflow
   states on `weft-workflow`; an activity waiting for an approval never runs on
   `weft-agent` or `weft-tool`. The fingerprint is checked by the policy engine
   before an activity is scheduled.
5. **No worker invents a queue name.** A new queue requires a change to this
   table plus the deployment ConfigMap in the same commit; workers must read
   the queue from configuration rather than hard-code it.
6. **Sticky queues are local-only.** Temporal's per-worker sticky queues are
   fine for workflow cache affinity, but must never be persisted as a routing
   target in workflow definitions.
7. **Versioning:** when a workflow definition changes incompatibly, register a
   new worker version and use Temporal worker versioning rules. Do not point a
   new worker at the old queue and rely on "last writer wins".

## Local verification

```bash
docker compose -f infrastructure/docker/docker-compose.yml --profile full \
  exec -T temporal temporal operator task-queue describe --address temporal:7233 \
  --namespace weft --task-queue weft-workflow
```

Not executed here: no Docker runtime is available on the DevOps machine. The
table above is the configuration contract for the service workstreams.
