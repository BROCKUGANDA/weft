# WEFT Tool Execution Protocol

How a tool is declared, gated, run, audited and evidenced.

**Vocabulary authority.** `packages/shared-types/src/ids.ts` (execution
levels, risk classifications), `packages/validation-schemas/src/index.ts`.
**Implementation.** `services/agent-runtime/src/agent_runtime/tools/registry.py`,
`tools/base.py`, `tools/builtin/`, `security/policy.py`,
`services/agent-runtime/config/tools.yaml`.

---

## 1. The registry contract

### 1.1 The declaration

Every tool is declared in `config/tools.yaml` with a fixed shape:

```yaml
- id: knowledge_search
  version: 1.0.0
  description: Lexical (BM25-style) retrieval over the run's org-scoped corpus.
  provider: builtin
  required_execution_level: observe
  risk: low
  timeout_ms: 10000
  rate_limit: { requests_per_minute: 120, burst: 30 }
  input_schema: { ... }
  output_schema: { ... }
```

`ToolDefinition.from_config` reads exactly these fields, with defaults
`version: '1.0.0'`, `required_execution_level: 'observe'`,
`risk: 'none'`, `timeout_ms: 10000` and `rate_limit.requests_per_minute: 0`
(no limit).

### 1.2 The seven fields that matter

| Field | Why it is not optional |
| --- | --- |
| `id` | The canonical name the model calls. It must match the policy's denied patterns and the run's allow-list exactly. |
| `input_schema` | Checked before the body runs. A tool with no schema accepts anything, which is why every built-in has one. |
| `output_schema` | Checked after the body runs. A tool whose output cannot be validated is a tool whose output cannot be trusted or cited. |
| `required_execution_level` | The minimum execution level. The policy refuses the call when the run's granted level is lower. |
| `risk` | Determines whether a human must approve. |
| `timeout_ms` | A tool that hangs must not hold a run open. |
| `rate_limit.requests_per_minute` | A tool that can be called unboundedly is an amplifier. |

### 1.3 The six built-in tools

| Tool | Level | Risk | Timeout | Rate limit | What it does |
| --- | --- | --- | --- | --- | --- |
| `json_query` | observe | none | 2 000 ms | 240/min | Extracts a value from JSON by dotted path. No evaluation, no code execution. |
| `arithmetic` | observe | none | 2 000 ms | 240/min | Evaluates a pure arithmetic expression through an AST whitelist. Digits, `+ - * / % **` and parentheses. |
| `document_extract` | prepare | low | 10 000 ms | 120/min | Extracts text from `text/plain`, `text/markdown`, `application/json` or `text/csv`. |
| `knowledge_search` | observe | low | 10 000 ms | 120/min | BM25 lexical retrieval over the run's organization-scoped corpus. |
| `incident_fixture` | observe | low | 5 000 ms | 120/min | Read-only access to the INCIDENT WEAVE demo dataset, filtered by a substring query. |
| `http_fetch` | prepare | medium | 15 000 ms | 30/min | An HTTP GET that fails closed unless the host is on the policy's egress allow-list. |

Note the risk gradient: the two `observe`-level tools with `none` risk compute
pure functions; the read tools carry `low`; the one tool that leaves the
machine carries `medium` and therefore requires a human approval by default.

### 1.4 The implementation side

A tool implementation is a `BuiltinTool` subclass with a `tool_id` and an
`async run(tool_input, ctx)` method. Six implementations live in
`tools/builtin/`. `ToolRegistry.register_configured` registers a definition
only when an implementation with a matching id exists; a definition with no
implementation is skipped with a `tool.no_implementation` warning.

That is the drift check. A declaration without an implementation does not
silently become a callable hole.

---

## 2. Risk classification

### 2.1 The five levels

`RISK_CLASSIFICATIONS` (`packages/shared-types/src/ids.ts`):
`none`, `low`, `medium`, `high`, `critical`, ranked 0–4 by `RISK_RANK`.

### 2.2 What the risk means

The risk classifies **the operation**, not the tool's usefulness. A tool's
risk is a property of what calling it does to the world.

| Risk | Meaning | Examples in this repository |
| --- | --- | --- |
| `none` | No effect outside the process | `json_query`, `arithmetic` |
| `low` | Reads data the run is already entitled to | `document_extract`, `knowledge_search`, `incident_fixture` |
| `medium` | Leaves the machine or touches an external system | `http_fetch` |
| `high` | Changes an external system's state | Not built in; reserved for connector-backed write tools |
| `critical` | Irreversible or safety-relevant | Not built in |

### 2.3 The default approval rule

`require_approval_for_risk` in the default policy is
`['medium', 'high', 'critical']`. So:

- `none` and `low` tools execute without a human.
- `medium` and above produce an approval request instead of an execution.

A `medium` tool is a normal operational tool. The default policy simply
insists that a person authorize the first egress.

### 2.4 The risk ceiling

`maxRisk` on the agent configuration, and the `maxExecutionLevel` on each
`DataPermission`, bound how far a run may reach. `PolicyEngine.risk_within_ceiling`
compares a candidate risk against a ceiling; a `None` ceiling permits
everything.

---

## 3. The execution levels

`EXECUTION_LEVELS`, ranked 0–3 by `EXECUTION_LEVEL_RANK`:

| Level | Rank | What a tool may do |
| --- | --- | --- |
| `observe` | 0 | Read what the run is already entitled to read. Nothing leaves the process. |
| `prepare` | 1 | Produce a change without applying it — extract, draft, transform, fetch for reading. |
| `review` | 2 | Produce a change that a human reviews before it is applied. |
| `execute` | 3 | Apply a consequential change, subject to the approval gates. |

`executionLevelAllows(granted, requested)` is true when the granted rank is at
least the requested rank.

### 3.1 Where the ceiling comes from

| Source | Effect |
| --- | --- |
| The run's mode | `simulation` → observe, `prepared` → prepare, `authorized` → execute |
| The tool's `required_execution_level` | The minimum the call needs |
| The policy's `max_execution_level_without_approval` | The ceiling that applies without a recorded human approval |
| `DataPermission.maxExecutionLevel` | The ceiling for a particular resource |

### 3.2 No self-authorization

`PolicyEngine.check_execution_level_ceiling(requested, ctx)` raises
`PolicyViolationError` in two cases: the request exceeds the policy
ceiling, or the request exceeds the run's granted level. There is no code
path by which an agent raises its own level.

---

## 4. The invocation pipeline

`ToolRegistry.invoke(tool_id, tool_input, ctx)` performs eight gates.

```
invoke(tool_id, tool_input, ctx)
 │
 ├─ 1. DEFINITION LOOKUP
 │     unknown id → DataNotFoundError (WEFT-DATA-002)
 │     no implementation → ToolExecutionError
 │
 ├─ 2. POLICY GATE  ── PolicyEngine.check_tool(definition, ctx)
 │     ├ emergency stop active       → denied
 │     ├ id in denied_tool_ids       → denied
 │     ├ id matches a denied pattern → denied
 │     ├ run allow-list excludes it  → denied
 │     ├ allow-list empty & unlisted → denied
 │     ├ required level > granted    → denied
 │     ├ risk requires approval     → APPROVAL (not an error)
 │     ├ secret-protected, no cred  → denied
 │     └ otherwise                  → allowed
 │       │
 │       ├ denied → audit(outcome=denied) → ToolPermissionDeniedError
 │       └ approval → build ApprovalRequest → audit → ApprovalRequiredError
 │
 ├─ 3. APPROVAL GATE  (see above)
 │
 ├─ 4. INPUT VALIDATION
 │     input vs input_schema → ToolExecutionError with the errors
 │
 ├─ 5. RATE LIMIT
 │     sliding 60 s window per tool → ToolRateLimitedError
 │
 ├─ 6. EXECUTION UNDER TIMEOUT
 │     asyncio.timeout(timeout_ms/1000) → ToolTimeoutError (WEFT-TOOL-002)
 │
 ├─ 7. OUTPUT VALIDATION
 │     output vs output_schema → ToolExecutionError (WEFT-TOOL-003)
 │
 └─ 8. AUDIT + EVIDENCE
       audit(outcome=success)
       Evidence { kind: 'tool_output', contentHash, snippet }
```

### 4.1 The denied path

A denial is audited before the exception is raised:

```python
ctx.audit({"action": "tool.invoke", "targetType": "tool",
           "targetId": tool_id, "outcome": "denied",
           "metadata": {"reason": decision.reason, "code": decision.code}})
```

The metric `weft_tool_denied_total` is incremented with the tool id as a
label. A denial is a recorded event, not a silent refusal.

### 4.2 The approval path

When the risk requires approval, the registry does **not** execute and does
**not** raise a plain denial. It builds the approval request and raises
`ApprovalRequiredError` carrying it:

```python
raise ApprovalRequiredError(
    f"tool {tool_id} requires human approval before execution",
    approval=approval, code=POLICY_APPROVAL_REQUIRED,
    details={"tool_id": tool_id})
```

The `ToolLoop` catches it, appends the approval to the outcome, records a
policy event with `WEFT-POLICY-002`, and stops the loop with the reason
`waiting_for_approval`. The run state becomes `waiting_for_approval`.

### 4.3 The rate limiter

`ToolRegistry._acquire` maintains a per-tool deque of call timestamps and
drops entries older than 60 seconds. When the deque already holds
`requests_per_minute` entries, the call is refused with
`ToolRateLimitedError` — which carries `WEFT-TOOL-003` and is marked
retryable.

### 4.4 The timeout

`asyncio.timeout(definition.timeout_ms / 1000)` wraps the implementation.
A `TimeoutError` becomes `ToolTimeoutError` with the WEFT-TOOL-002 code, the
timeout value in its details, and an audit record with outcome `failure`.

### 4.5 The output check

The output is validated against `output_schema` after the body returns. A
violating body raises `ToolExecutionError` with `WEFT-TOOL-003` and the
schema errors. The body never becomes evidence, because the evidence record
is created *after* the output check passes.

---

## 5. The sandbox rules

### 5.1 Egress

`http_fetch` is the only built-in tool that leaves the machine, and it fails
closed.

The default policy sets `network.egress_allowlist: []` — **no outbound HTTP
from tools at all**. A host must be added explicitly. The policy also bounds:

| Setting | Default | Effect |
| --- | --- | --- |
| `egress_allowlist` | `[]` | Exact hostnames; subdomains of an entry are permitted |
| `max_response_bytes` | 1 048 576 | The response body is truncated at one mebibyte |
| `allowed_content_types` | `application/json`, `text/plain`, `text/markdown`, `text/csv` | A response of another type is refused |

### 5.2 Denied tool patterns

The default policy refuses these patterns at **both** registration and
invocation:

```
shell*      shell_*      exec*      process_*
*sql*       db_query*    file_write*      file_delete*
```

The pattern is matched with `re.fullmatch` after `*` is replaced with `.*`.
A tool whose id matches is never registered and never invoked. The
`ToolRegistry.register` check and the `PolicyEngine.check_tool` check are
independent, so a policy change between registration and invocation still
refuses the call.

### 5.3 No evaluation

`arithmetic` parses its expression and evaluates it against an AST
whitelist: numbers and the operators `+ - * / % **` with parentheses. There
is no name resolution, no attribute access, no function call and no string
operation. `json_query` walks a dotted path; it does not evaluate anything.

### 5.4 No shell

There is no shell tool in the registry. The policy's denied patterns make
that explicit rather than relying on the absence of an implementation.

### 5.5 The fixture loader

`incident_fixture` reads its dataset through a loader bound to the tool
context. The loader resolves a name inside `WEFT_FIXTURES_DIR` and refuses
any name that would escape that directory:

```python
path = (self.settings.fixtures_dir / f"{name}.json").resolve()
if not str(path).startswith(str(self.settings.fixtures_dir.resolve())):
    raise ValueError("invalid fixture name")
```

### 5.6 The tool context

Everything a tool may know about the run that invoked it is in `ToolContext`:

| Field | Purpose |
| --- | --- |
| `run_id`, `agent_id`, `organization_id`, `workspace_id` | Identity of the caller |
| `correlation_id` | The join key back to the request |
| `execution_level` | The run's granted level. **Fixed at run start.** |
| `permissions` | The `DataPermission` grants, checked by `has_permission` |
| `allowed_tool_ids`, `allow_unlisted_tools` | The run's tool grant |
| `documents` | The organization-scoped corpus the tool may read |
| `security` | The policy's security envelope: the egress allow-list and the caps |
| `metadata` | Scenario and evaluation metadata; never attacker-controlled at runtime |
| `audit_sink` | Where audit records go |

A tool cannot read the policy file, the environment, or the filesystem
outside the fixture directory. What it can reach is what `ToolContext`
carries.

### 5.7 Permission checks

`ToolContext.has_permission(resource, action)` matches a grant whose
`resource` pattern is `*`, exactly the resource, or a prefix of the
resource, and whose `actions` contain the action or `*`. A tool that checks
its own permissions is a tool that can be granted too little; the policy
engine remains the outer gate.

---

## 6. Auditing and evidence

### 6.1 The audit record

Every invocation writes one record, whatever the outcome:

```json
{ "occurredAt": "...", "organizationId": "...", "runId": "...",
  "agentId": "...", "correlationId": "...",
  "action": "tool.invoke", "targetType": "tool", "targetId": "...",
  "outcome": "success" | "denied" | "failure",
  "metadata": { "toolRunId": "...", "durationMs": 1840 } }
```

A denial adds `reason` and `code`; a failure adds `error`; a timeout adds
`error: 'timeout'`.

### 6.2 The evidence record

A successful call produces exactly one:

```json
{ "id": "evd_...", "kind": "tool_output",
  "source": "knowledge_search", "title": "tool:knowledge_search",
  "contentHash": "<sha256 of the serialized output, truncated to 32 hex chars>",
  "snippet": "<first 280 characters of the serialized output>" }
```

The hash is `hashlib.sha256(json.dumps(output, sort_keys=True).encode()).hexdigest()[:32]`
— sorted keys, so two identical outputs always hash the same.

### 6.3 The metrics

| Metric | Type | Labels |
| --- | --- | --- |
| `weft_tool_invocations_total` | counter | `tool`, `outcome` |
| `weft_tool_denied_total` | counter | `tool` |
| `weft_tool_approval_required_total` | counter | `tool` |
| `weft_tool_failures_total` | counter | `tool`, `reason` |
| `weft_tool_timeouts_total` | counter | `tool` |
| `weft_tool_latency_ms` | histogram | `tool` |

---

## 7. Adding a tool

1. Declare it in `config/tools.yaml` with an id, a description, an
   execution level, a risk, a timeout, a rate limit and both schemas.
2. Implement it as a `BuiltinTool` subclass with a matching `tool_id`.
3. If it leaves the machine, set `risk` to at least `medium`, so the default
   policy requires a human. If it reaches the network, also respect the
   egress allow-list and the response caps.
4. If it needs a credential, list it under `secret_protected_tools` so it
   fails closed without one.
5. Add it to the mission's `allowedToolIds` — and only then can it run.
6. Re-run `node scripts/verify.mjs` and `pytest` in
   `services/agent-runtime`.

---

## 8. Verification status

**What was done.** This document was written by reading
`services/agent-runtime/src/agent_runtime/tools/registry.py`,
`tools/base.py`, `tools/builtin/*.py`, `security/policy.py`,
`config/tools.yaml`, `config/policies/default.yaml` and
`vocabulary.py`. The six built-in tools' levels, risks, timeouts and rate
limits were read from `config/tools.yaml` directly. The eight gates are
listed in the order the source executes them.

**What was not done.**

- No tool was invoked. The pipeline was read, not run.
- The built-in tools' *behaviour* is described from their docstrings and
  schemas. The `json_query` dotted-path semantics, the `arithmetic` AST
  whitelist, the `document_extract` format handling, the `knowledge_search`
  BM25 scoring and the `http_fetch` allow-list check were read but not
  executed.
- The claim that `http_fetch` refuses a non-allowlisted host was read from
  the tool's implementation and from the policy's empty allow-list. It was
  not observed at runtime, and no HTTP request was made.
- The claim that `arithmetic` rejects anything outside its AST whitelist was
  read from the implementation. It was not fuzzed.
- The fixture path-escape check was read. It was not tested with a hostile
  fixture name.
- The metrics in section 6.3 are read from `telemetry/metrics.py`; no metric
  was observed being emitted.
- `sensitive material` redaction of a tool result is implemented in
  `execution/agent_runner.py` via `redact_mapping`, and covered by
  `tests/test_security.py`; it was not executed here.
