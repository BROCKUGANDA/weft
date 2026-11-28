# Contributing to WEFT

Read `AGENTS.md` at the repository root first. It is the authority for the
language boundaries, product rules and verification expectations.

## The identifier rule

**No component may invent its own identifier format, enum value, API response
shape, database entity or design token.** All canonical vocabulary lives in
`packages/`:

- `@weft/shared-types` — prefixed ULIDs (`org_`, `wsp_`, `agt_`, `run_`, …),
  domain enums and domain shapes;
- `@weft/validation-schemas` — zod validation for every API boundary;
- `@weft/event-protocol` — event envelopes, WebSocket frames, sequence rules;
- `@weft/api-contracts` — the REST endpoint table and generated `openapi.json`;
- `@weft/design-tokens` — Obsidian Loom tokens and themes;
- `@weft/glyph-assets` — the original glyph family and brand marks.

If a capability needs a new identifier, enum value or endpoint, change the
owning package and regenerate the derived artifacts **in the same commit**:
`make openapi`, `make glyphs`. CI's `contract-check` and `glyph-check` jobs fail
on drift. Infrastructure is not exempt: task queue names, metric names, ports,
seed identifiers and configuration keys must reference this vocabulary.

## Development setup

Prerequisites: Node >= 20 (CI uses 22), Python >= 3.12, Docker 24+ with Compose
v2, PostgreSQL 16 + pgvector, Redis 7, Temporal 1.24+, Unity 6 and the PICO SDK
only when working on the spatial client.

```bash
npm ci                                  # install all Node workspaces
cp infrastructure/docker/.env.example infrastructure/docker/.env
cp infrastructure/secrets/.env.example infrastructure/secrets/.env.local
make dev                                # start the core profile
make migrate                            # apply services/core-api/migrations/*.sql
make seed                               # create dev org/workspace/agents via API
make verify                             # everything CI runs, locally
```

Docker specifics:

```bash
make compose-up PROFILE=core             # core-api + PostgreSQL + Redis
make compose-up PROFILE=full             # every service + monitoring
make compose-up PROFILE=observability    # monitoring + data services
make logs                                # follow all container logs
make compose-down                        # stop, keep named volumes
node scripts/dev-up.mjs core,full        # direct wrapper, supports profiles
node scripts/dev-down.mjs -- -v          # stop AND delete volumes
```

Run individual parts without Docker where possible:

```bash
npm run typecheck                        # all Node workspaces
npm test                                 # all Node workspaces with tests
cd services/agent-runtime && pytest -q  # Python runtime
make openapi                             # regenerate packages/api-contracts/openapi.json
make glyphs                              # regenerate packages/glyph-assets/assets
```

The UI console is `apps/weft-studio` (http://localhost:3000). The WebSocket
stream path is `/api/v1/stream`, owned by `@weft/event-protocol`; the gateway
must not invent a second path.

## Code standards

- TypeScript strict mode; no `any` at a package or API boundary.
- Python: type-annotated functions, `ruff`/`pytest` clean; no module may import
  from TypeScript sources (mirror the vocabulary deliberately instead).
- C#: Unity code keeps DTO shapes in `Assets/Scripts/Data/Dto` aligned with
  `@weft/shared-types`; never hand-write a new id prefix.
- Every change ships tests that run **without external services**.
- Commit messages follow `type(scope): summary`, e.g.
  `feat(workflows): add branch join scheduling`.
- Never log, inline into an event, or export a credential or secret payload.
- Never display a tool result the backend did not record, or animate activity
  without a real event envelope.

## Architecture decision records (ADRs)

An ADR is required when a change affects a trust boundary, an identifier
format, a contract, a persistence schema, a task-queue routing rule or a
deployment topology. Put ADRs in `docs/architecture/adr/` as
`NNNN-short-title.md` with: status (proposed/accepted/superseded), context,
decision, alternatives, consequences and verification evidence. Update the ADR
index in the same commit. Superseding an ADR links back to the old one; it never
silently rewrites history.

## Evidence policy for AI-assisted work

AI assistance is allowed. Accountability is not transferable:

1. The human author must run the relevant checks locally (`make verify`) and
   attach the output, or link the passing CI run, in the PR description.
2. Claims must state **what was actually executed**. "Unity APK built" is only
   true if a runner with the PICO toolchain produced an APK. CI performs
   structural Unity validation only.
3. Each AI-assisted PR records: the prompt/intent, the files changed by the
   agent, the checks executed by the human, and any check that was skipped and
   why. Skipped checks are listed, never presented as passes.
4. Generated contract artifacts must be diffed, not assumed correct. A change
   to `packages/api-contracts/src/index.ts` without a regenerated
   `openapi.json` is a blocking review finding.
5. No agent may approve its own consequential operation; approvals bind to an
   operation fingerprint and are decided by a human reviewer.

## Pull requests

- Keep changes scoped to one workstream; do not mix contract changes with
  deployment refactors.
- Fill the PR template. Link the ADR and the verification evidence.
- CODEOWNERS review is required for the paths it covers. Owners are placeholders
  in this repository and must be replaced with real teams before branch
  protection is enabled.
- CI must be green. `make verify` is the local equivalent; a SKIP is acceptable
  only when the reason is documented (for example, no services running).

## License

See `LICENSE`. Brand assets and glyph geometry are original work; third-party
dependencies keep their own licenses.
