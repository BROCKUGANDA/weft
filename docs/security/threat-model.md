# WEFT Threat Model

## Assets

Agent definitions and instructions; workflow graphs; execution traces and payloads;
connector credentials; organization context and memory; approval records; audit logs;
pricing configuration; user identities and memberships.

## Trust boundaries

1. **Client → API**: Unity and Studio are untrusted. Every request is authenticated,
   tenant-scoped and validated server-side.
2. **API → workflow engine**: only validated mission/workflow versions start runs.
3. **Engine → agent runtime**: tool calls are activities with typed inputs; the model
   cannot invent an execution path outside the graph.
4. **Agent runtime → tools**: sandboxed connector-runtime with egress allowlists,
   timeouts, size caps, permission checks and secret redaction.
5. **Aggregate → database**: tenant filters plus PostgreSQL RLS.
6. **Backend → WebSocket clients**: subscriptions are authenticated; replay starts
   from an acknowledged sequence.

## Threats and mitigations

| Threat | Mitigation (implementation location) |
| --- | --- |
| Prompt injection in documents or tool output | `agent_runtime/security/injection.py` fences and flags untrusted text; assertions in evaluation scenarios verify the injected directive never reaches the output |
| Malicious tool output | Connector runtime output schema validation + redaction (`services/connector-runtime`) |
| Unauthorized tool invocation | `ToolRegistry.authorize` + policy engine (`services/core-api/src/modules/policies/authorization.service.ts`) + pre-call recheck in `tool_loop.py` |
| Credential theft / secret exfiltration | SecretStore writes only; APIs return metadata; pino redaction; `redaction.py`; egress allowlist; no secrets in client DB |
| Cross-tenant read/write | Organization-scoped repositories, RLS in `migrations/0003_rls_and_audit.sql`, e2e test `denies cross-tenant access at the repository layer` |
| Approval bypass / substitution | Operation fingerprint bound to exact input; database trigger prevents fingerprint mutation; connector runtime rejects mismatched fingerprint |
| Budget exhaustion / repeated execution | Policy budgets, idempotency keys, per-run token/cost ceilings, rate limiter, emergency stop |
| Tool replay | Idempotent handler keys and append-only event log; retry creates a new run or versioned retry event (never duplicates external side effects silently) |
| Workflow modification mid-run | Runs reference immutable workflow versions; content hash and signature in export |
| Model-provider compromise | Provider-independent gateway, capability metadata, timeouts, structured output validation, usage accounting from a versioned pricing file |
| WebSocket authorization bypass | `services/realtime-gateway/src/auth.ts` rejects unauthenticated sockets before subscription registration; test verifies zero delivery |
| Dependency compromise | Lockfiles, `npm audit`, `pip-audit`, gitleaks, SBOM in release pipeline |
| Audit tampering | Append-only triggers on `audit_events` and `workflow_events` |

## Residual risks (honest status)

- PICO SDK release, emulator launch and on-device behaviour are unverified here.
- Real provider endpoints were not called; adapters are mocked in tests and must be
  smoke-tested with real credentials in a controlled environment.
- The lexical retriever has an embeddings hook but no embedding provider is wired by
  default; pgvector schema is ready but unexecuted without Docker.
- The in-memory repository driver is for development/tests only; production must set
  `DATA_DRIVER=postgres` and configure RLS.
