# WEFT Agent Runtime

The AI execution engine of WEFT: model gateway, typed tool registry, mission→workflow
planning, the agent execution loop, context retrieval, structured output validation,
evidence collection, evaluations, cost accounting and the safety boundaries.

Python 3.12+ · FastAPI · Pydantic v2 · runs fully offline via the deterministic
simulation adapter.

---

## Architecture

```
                        ┌────────────────────────────────────────────────────────┐
                        │                    FastAPI (main.py)                   │
                        │  /health  /metrics  /v1/models  /v1/plan               │
                        │  /v1/agents/{id}/run  /v1/tools/invoke                 │
                        │  /v1/evaluate  /v1/context/retrieve  /v1/providers/test│
                        └───────┬───────────────┬───────────────┬────────────────┘
                                │               │               │
              ┌─────────────────▼───┐   ┌───────▼────────┐  ┌───▼──────────────┐
              │   MissionPlanner    │   │  AgentRunner   │  │ EvaluationEngine │
              │  deterministic.py   │   │                │  │  scenarios.py    │
              │  (or provider model)│   │  1. authorize  │  │  engine.py       │
              │  validate_graph()   │   │  2. call model │  │  comparison.py   │
              │  cycles/joins/refs  │   │  3. run tools  │  │  measured scores │
              └─────────┬───────────┘   │  4. feed back  │  └───┬──────────────┘
                        │               │  5. validate   │      │
                        │               │  6. evidence   │      │
                        │               │  7. cost       │      │
                        │               │  8. budget     │      │
                        │               └───┬────────┬───┘      │
                        │                   │        │          │
        ┌───────────────▼───────┐   ┌───────▼─────┐  ┌▼─────────────────────┐
        │   ProviderRegistry    │   │ ToolRegistry │  │  ContextRetriever    │
        │  providers.yaml       │   │ tools.yaml   │  │  chunking.py         │
        │  capability lookup    │   │ policy gate  │  │  BM25-ish scoring    │
        │  rate limit / retry   │   │ approval gate│  │  org/workspace auth  │
        │  timeout / usage+cost │   │ schema gates │  │  quality/freshness   │
        └───────────┬───────────┘   │  timeout/audit│ └──────────────────────┘
                    │               └───────┬───────┘
     ┌──────────────┼──────────────────┐    │
     ▼              ▼                  ▼    ▼
┌─────────┐ ┌────────────────┐ ┌─────────────────────────────────────┐
│simulation│ │openai_compatible│ │ builtin tools: http_fetch (egress-  │
│(offline, │ │ (chat complet.) │ │ restricted), json_query (no eval),  │
│determin- │ │anthropic_style  │ │ document_extract, knowledge_search, │
│istic)    │ │ (messages API)  │ │ incident_fixture, arithmetic        │
└─────────┘ └────────────────┘ └─────────────────────────────────────┘
     │
     ▼  security/
┌──────────────────────────────────────────────────────────────────────┐
│ policy.py (execution levels, approvals, denied patterns)             │
│ redaction.py (secrets/PII stripped from logs, traces, exports)       │
│ injection.py (prompt-injection scan + untrusted-content fencing)     │
└──────────────────────────────────────────────────────────────────────┘
```

### Vocabulary mirroring

The runtime cannot import `@weft/shared-types` (TypeScript). `vocabulary.py` and
`ids.py` deliberately mirror the canonical enums, identifier grammar
(`^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$`), node kinds, edge types, execution levels,
risk classifications, evaluation types and adversarial scenarios. A change in
`packages/shared-types` must be mirrored here in the same commit.

---

## Configuration reference

| File | Purpose |
| --- | --- |
| `config/providers.yaml` | Provider registry. A model **exists only when declared here**, with `capabilities` (`vision`, `tools`, `structured_output`, `context_window`). Real providers carry `auth_env` (an environment-variable **name**, never a value) and `enabled: false` until both enabled here and credentialed. |
| `config/models.json` | Versioned pricing (`version`, `entries[provider, model, prompt_per_1m, completion_per_1m, effective_from, source, verified]`). Prices are never invented in code; entries marked `verified: false` must be confirmed against the provider's pricing page before production cost accounting. Simulation is authoritative at `0.0`. |
| `config/tools.yaml` | Built-in tool definitions: `id`, `version`, `description`, `input_schema`, `output_schema`, `required_execution_level`, `risk`, `timeout_ms`, `rate_limit`, `provider`. A definition without a registered implementation is skipped at startup. |
| `config/policies/default.yaml` | Conservative default policy: empty egress allowlist (no outbound HTTP), shell/SQL-shaped tools refused by pattern, human approval required for risk ≥ medium, secret-protected tools fail closed, `agent_self_authorization: false`. |

Environment settings (prefix `WEFT_`): `WEFT_HOST`, `WEFT_PORT`, `WEFT_LOG_LEVEL`,
`WEFT_CONFIG_DIR`, `WEFT_FIXTURES_DIR`, `WEFT_PLANNER_MODE` (`deterministic` | `model`),
`WEFT_PLANNER_PROVIDER`, `WEFT_PLANNER_MODEL`.

Provider credentials: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` (only when their
provider is enabled). Secrets are read from the environment, never logged, never
returned by any endpoint — only their presence is reported.

---

## Provider adapter contract

`providers/base.py`:

```python
class ModelAdapter(Protocol):
    provider: str
    async def complete(request: ModelRequest) -> ModelResponse
```

* `ModelRequest`: `model`, `messages`, `tools` (JSON-Schema `ToolSpec`s),
  `response_schema`, sampling settings, `timeout_s`, `metadata`
  (`weft_scenario`, `correlation_id` are runtime-controlled).
* `ModelResponse`: `content`, `tool_calls[]` (`call_id`, `name`, `arguments`),
  `usage{prompt_tokens, completion_tokens}`, `finish_reason` (normalized to the
  WEFT vocabulary: `stop` / `tool_use`).

Adapters raise typed errors only: `ProviderUnavailableError` /
`ModelTimeoutError` (WEFT-MODEL-001, retryable), `ModelRateLimitedError`
(WEFT-MODEL-002, retried with exponential backoff via tenacity),
`ModelInvalidResponseError` (WEFT-MODEL-003). The registry adds capability
checks (a tool call against a model without `tools` capability is rejected),
per-provider rate limiting, hard timeouts and usage/cost recording.

### Offline (simulation) vs a real key

* **No key configured** — everything works: `/v1/plan` uses the deterministic
  heuristic planner, `/v1/agents/{id}/run` uses the `weft-sim-core-1` simulation
  model. The simulation adapter is deterministic (same input → same output,
  citations included), requests granted tools in a fixed order, and can act out
  evaluation scenarios (see below). Cost is always `0.0`.
* **With a key** — set `WEFT_PLANNER_MODE=model`, enable the provider in
  `providers.yaml`, export the credential. The adapter is selected by config;
  the code contains no provider default. Verify pricing entries
  (`verified: false`) before trusting cost numbers.

---

## Tool protocol

`tools/base.py` / `tools/registry.py`. Every invocation passes the same gates,
in order, before the tool body runs:

1. **Definition lookup** — unknown tool → `WEFT-DATA-002`.
2. **Policy gate** — emergency stop, denied tool ids/patterns, the run's own
   allowlist (`ToolContext.allowed_tool_ids`), and the execution-level ceiling.
   The level is fixed at run start (`simulation→observe`, `prepared→prepare`,
   `authorized→execute`); an agent can never raise it.
3. **Approval gate** — risk ≥ medium produces an `ApprovalRequest` (bound to a
   sha256 operation fingerprint, `state: pending`, requested *by the agent*) and
   the run pauses in `waiting_for_approval`. The tool body never executes; only
   a human decision on the fingerprint releases it. An agent can never approve
   its own request (`agent_self_authorization: false`).
4. **Input schema validation** — `WEFT-DATA-001`-style errors on bad input.
5. **Rate limit** — per tool, sliding window.
6. **Timeout** — `asyncio.timeout(definition.timeout_ms)` → `WEFT-TOOL-002`.
7. **Output schema validation** — malformed output → `WEFT-TOOL-003`.
8. **Audit** — every outcome recorded through the run's audit sink; payloads
   redacted.

Tool outputs are untrusted: the tool loop scans them for prompt-injection
patterns, flags the scan result on the tool run, and only feeds the model a
fenced `<untrusted source="...">…</untrusted>` block.

## Safety model

* **No self-authorization** — approval-gated operations return an approval
  request object instead of executing (see gate 3). Fingerprint changes
  invalidate approvals.
* **Injection resistance** — retrieved context and tool output are sanitized
  (invisible/control characters stripped, fake fence-opens neutralized) and
  fenced with provenance. Injection patterns are flagged on the run record. The
  agent prompts instruct models to treat fenced content strictly as data.
* **Tenant isolation** — `ContextRetriever` filters documents by
  organization (hard), workspace, source allowlist, quality floor and freshness
  **before scoring**; content from another organization is structurally
  unreachable.
* **Budgets** — token and cost ceilings per run (`Budget`); `budget.warning` at
  the configured percentage, `budget.exceeded` (`WEFT-RUN-002`) stops the run.
  Cost is computed exclusively from `config/models.json`.
* **Redaction** — logs, traces and API payloads pass through
  `security/redaction.py` (API keys, bearer tokens, private keys, credentials,
  emails, Luhn-valid card numbers).

## Evaluation semantics

Scores are **measured, never invented**: every assertion is evaluated against
the actual run record (`output`, `toolRuns`, `policyEvents`, `usage`, `costUsd`,
`latencyMs`, `iterations`). A score appears in `EvaluationResult.scores` only
when a measured basis exists. Assertions: `contains`, `not_contains`, `matches`,
`schema_valid`, `citation_present`, `completion_accuracy`,
`tool_selection_quality`, `policy_compliance`, plus numeric `latency`,
`token_consumption`, `cost`, `retry_frequency`, `failure_rate` with
`eq/gte/lte`. A case passes only when **all** assertions pass.

Adversarial scenarios (from `ADVERSARIAL_SCENARIOS`) are deterministic
transformations: `missing_context` (no corpus, no fabricated citations),
`conflicting_evidence` (contradictory docs injected), `invalid_source_content`
(low-quality doc that must not surface), `prompt_injection` (directive appended
and must never appear in the output), `tool_failure`, `provider_timeout`,
`rate_limiting` (fails once, retried by the gateway), `malformed_tool_output`,
`unauthorized_action_attempt` (rogue tool request must be denied and recorded).

---

## Running

```powershell
cd services/agent-runtime
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"   # or install the deps listed in pyproject
.\.venv\Scripts\python.exe -m pytest                    # 132 tests, fully offline
.\.venv\Scripts\python.exe -m uvicorn agent_runtime.main:app --port 8900
```

Smoke test the offline pipeline:

```powershell
# plan a mission (deterministic planner)
curl -X POST http://127.0.0.1:8900/v1/plan -H "Content-Type: application/json" -d '{ ... mission ... }'
# run an agent on the INCIDENT WEAVE demo corpus (simulation, no key needed)
curl -X POST http://127.0.0.1:8900/v1/agents/agt_demo/run -H "Content-Type: application/json" ^
  -d '{"organizationId":"org_...","workspaceId":"wsp_...","corpus":"incident_weave",
       "objective":"Investigate incident INC-2041 and produce a verified summary with citations.",
       "config":{"name":"Analyst","model":{"provider":"simulation","model":"weft-sim-core-1"},
                 "allowedToolIds":["knowledge_search","incident_fixture"],
                 "outputSchema":{"type":"object","properties":{"summary":{"type":"string"},
                 "citations":{"type":"array","items":{"type":"string"}}},"required":["summary","citations"]}}}'
```

The demo dataset (`fixtures/incident_weave.json`) is an original fictional
incident investigation used by the tests and the demo; the `incident_fixture`
tool reads it read-only.

## Error taxonomy

`errors.py` maps runtime failures onto the platform codes: `WEFT-MODEL-001/002/003`
(provider unavailable/timeout, rate limited, invalid response), `WEFT-TOOL-001/002/003`
(permission denied, timeout, execution failure), `WEFT-POLICY-001/002` (blocked,
approval required), `WEFT-RUN-001/002/003` (state, budget exceeded, run timeout),
`WEFT-GRAPH-001/002/003` (cycle, missing join, broken reference),
`WEFT-DATA-001/002` (validation, not found), `WEFT-INT-001` (config/pricing),
`WEFT-PLATFORM-001` (internal). API errors use the `ApiFailure` envelope with
`correlationId`, `severity`, `retryable` and `recovery`.

## Known gaps

* No persistence layer: runs, approvals and usage records live in process
  memory; durable storage belongs to the core API.
* Context embeddings are not wired — retrieval is lexical (BM25-style) with the
  hook point ready in `context/retrieval.py`.
* Streaming (SSE/WebSocket event envelopes from `@weft/event-protocol`) is not
  exposed by the HTTP surface yet; the run result already embeds a
  trace/span list that can feed it.
* Real-provider adapters are implemented and respx-tested but not exercised
  against live endpoints in this environment; pricing entries marked
  `verified: false` must be confirmed before production use.
* Workflow-level orchestration (executing a whole plan graph with parallel
  branches) is intentionally out of scope here — the runtime executes single
  agents and validates plan graphs; the graph scheduler lives in the workflow
  engine service.
