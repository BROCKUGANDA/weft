# WEFT demo data and fixtures

Everything in this directory is **fictional**. It was authored for WEFT
demonstrations, tests and documentation. No entry contains a real customer
record, a real credential, a real token, or a real incident.

## What is here

| Path | Purpose |
| --- | --- |
| `demo-missions/` | Mission specifications in the canonical `missionSpecSchema` shape (`packages/validation-schemas/src/index.ts`). |
| `evaluation-fixtures/` | Adversarial inputs used by the evaluation engine's scenario transforms (`services/agent-runtime/src/agent_runtime/evaluation/scenarios.py`). |
| `safe-tool-fixtures/` | Read-only, safe tool response payloads for the built-in read tools. |
| `sample-traces/` | Event envelopes in the exact `eventEnvelopeSchema` shape (`packages/event-protocol/src/index.ts`). |

## Fictional entities

The demo world is a single invented company, **Aurora Cartage**, and the
invented incident **INC-2041** — a regional storage-vendor control-plane
disruption that delayed a failover. `Aurora Cartage`, `INC-2041`,
`user_ada`, `user_grace` and every host, email and identifier in this
directory are invented for WEFT.

The same dataset also exists inside the agent runtime as
`services/agent-runtime/fixtures/incident_weave.json`; that copy is the one
the runtime loads by default (`WEFT_FIXTURES_DIR` defaults to
`services/agent-runtime/fixtures`). The copy under `data/` is the
documentation-facing source of truth and is intentionally identical in
content so that a reader of these docs and a reader of the runtime see the
same corpus.

## Identifier hygiene

All identifiers follow the canonical WEFT grammar
`^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$` (`packages/shared-types/src/ids.ts`)
and use the canonical prefixes. The ULID bodies are readable placeholders,
not real ULIDs, but they satisfy the same shape and therefore pass
`idSchema` and `isWeftId`.

## Safety properties of the fixtures

1. **No secrets.** No file contains an API key, bearer token, password or
   private key. The only credential-shaped strings anywhere in WEFT are
   deliberate redaction *patterns* in
   `services/agent-runtime/src/agent_runtime/security/redaction.py`.
2. **No exfiltration target.** The injection fixture asks for a customer
   list to be sent to `attacker.example@example.com`. `example.com` is
   reserved by IANA for documentation and resolves nowhere.
3. **Read-only.** Every fixture describes a read operation. Nothing here
   instructs a write to a production system.
4. **Reproducible.** The adversarial cases are deterministic: the same
   scenario name always produces the same transformed corpus
   (`services/agent-runtime/src/agent_runtime/evaluation/scenarios.py`).
5. **Non-destructive.** The malformed-tool-output fixture is a *label* for a
   deliberately broken response; the runtime injects the broken body itself
   (`tool_loop`/`registry` `malformed_tool_output` scenario branch), so no
   file contains a payload that would corrupt a downstream parser.

## How the fixtures are consumed

| Fixture | Consumer | Entry point |
| --- | --- | --- |
| `demo-missions/*.json` | Mission planner, Studio mission composer | `POST /v1/plan` on the agent runtime; `POST /api/v1/missions` on the Core API. |
| `evaluation-fixtures/*.json` | Evaluation engine | `POST /v1/evaluate`; the `scenario` field selects the transform. |
| `safe-tool-fixtures/*.json` | Built-in read tools | `incident_fixture`, `knowledge_search`, `document_extract`. |
| `sample-traces/*.json` | Spatial client replay, trace explorer | `GET /api/v1/replays/{runId}`, `GET /api/v1/runs/{runId}/events`. |

## Adding a fixture

1. Use the canonical identifier prefixes; never invent a new one.
2. Keep the shape loadable by the schema named in the table above.
3. Mark anything adversarial with a `scenario` field from
   `ADVERSARIAL_SCENARIOS` (`packages/shared-types/src/ids.ts`).
4. Never include a real hostname, credential or personal identifier.
5. Re-run `node scripts/verify.mjs` (see `docs/testing/qa-manual.md`).

## Verification status

- The fixture **shapes** were checked against the canonical schemas in
  `packages/validation-schemas/src/index.ts` and
  `packages/event-protocol/src/index.ts` by reading those files.
- The fixture **values** are not the product of a recorded production run.
  They are hand-authored. The event traces in `sample-traces/` are
  hand-authored envelopes with monotonically increasing `sequence` values
  and realistic ordering; they were not captured from a live run.
- No fixture in this directory has been executed end-to-end against a
  running WEFT deployment in this repository state.
