# WEFT — Repository Guide for Coding Agents

This repository is a monorepo for **WEFT — The Spatial Operating System for Human-Governed AI
Teams**. Read this file before changing anything.

## The one rule that matters

**Nothing in this repository may invent its own identifier format, enum value, API response
shape, database entity or design token.** The canonical vocabulary lives in `packages/`:

| Package | Authority for |
| --- | --- |
| `@weft/shared-types` | Identifiers (`agt_…`), domain enums, workflow graph model, agent config, mission/run/trace/approval/evaluation/policy shapes, graph topology helpers |
| `@weft/validation-schemas` | Runtime validation for every API boundary (zod) |
| `@weft/event-protocol` | Versioned execution event envelopes, WebSocket frames, sequence rules, `VISUAL_BINDINGS` |
| `@weft/api-contracts` | The REST endpoint table (method + path + role + summary) and the generated `openapi.json` |
| `@weft/design-tokens` | Obsidian Loom colour/type/space/motion/material/spatial tokens and the three themes |
| `@weft/glyph-assets` | The original glyph family (32-unit viewBox, 1.75 stroke) and brand marks |

If a capability needs a new identifier, enum value or endpoint, add it **to the package**
and regenerate the derived artifacts (`packages/api-contracts/scripts/generate-openapi.mjs`,
`packages/glyph-assets/scripts/generate-glyphs.mjs`).

## Language boundaries

- **TypeScript services** (`services/core-api`, `services/workflow-engine`, `services/realtime-gateway`,
  `services/connector-runtime`, `services/evaluation-service`) import the packages above.
- **The Python runtime** (`services/agent-runtime`) cannot import TypeScript. It mirrors the
  vocabulary deliberately, and the two are kept aligned by the shared package definitions —
  a change in `packages/shared-types` must be mirrored in `services/agent-runtime/src/agent_runtime/`
  in the same commit.
- **The Unity client** (`apps/weft-spatial`) cannot import the packages at build time. It reads
  `packages/design-tokens/src/tokens.json` and the glyph assets through the importer scripts and
  mirrors the DTO shapes in `Assets/Scripts/Data/Dto`.

## Non-negotiable product rules

1. Never substitute decorative graphics for functional capability.
2. Never show a tool result the backend did not record.
3. Never animate "activity" that is not backed by a real event envelope.
4. Never bypass a policy check; the policy engine is the only path to a consequential operation.
5. Never let an agent authorize its own operation — approvals bind to an operation fingerprint.
6. Never show a progress percentage that is not grounded in real processing; show stages instead.
7. Never expose credentials, tokens or secret payloads in the client, the logs or an export.
8. Never silently overwrite a newer server revision with a stale local one.
9. Never let one component's failure crash another environment — every boundary isolates errors.
10. Never claim a capability is verified when it was not executed in the target environment.
    Record the actual verification status instead.

## Verification expectations

- Every change ships with tests that run without external services.
- `npm test` and `npm run typecheck` cover the Node workspaces; `pytest` covers the Python runtime.
- `node scripts/verify.mjs` (or `make verify`) runs the full local verification sweep, including
  the OpenAPI/glyph/edge-matrix drift checks.
- CI runs the same checks; the Unity job validates project structure, because no Unity runtime
  is available in CI. An APK build requires a runner with the PICO toolchain.

## Commit conventions

`type(scope): summary` — `feat(workflows): add branch join scheduling`, `fix(api): enforce tenant scope on trace export`,
`docs(security): document approval fingerprint binding`.
