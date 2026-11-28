# WEFT release checklist

Use this for every tagged release. Check each item and record evidence (commit
SHA, workflow run URL, checksum file) in the release notes.

## Pre-release

- [ ] Version bumped consistently in the root `package.json`, workspace
      packages and the tag name (`vX.Y.Z`). No component invented a new
      identifier, enum value, endpoint or design token; changes went through
      `packages/` and derived artifacts were regenerated.
- [ ] `make verify` passes locally (typecheck, tests, OpenAPI/glyph/edge-matrix
      drift checks, YAML syntax where available). Record skip messages.
- [ ] CI `lint-and-typecheck`, `unit-tests`, `python-tests`, `contract-check`,
      `glyph-check`, `edge-matrix-check`, `security`, `docker-build` and
      `unity-asset-validation` are green on the release commit.
- [ ] Database migrations reviewed for forward-only compatibility;
      `schema_migrations` checksums unchanged for applied files.
- [ ] Temporal task queues and namespace names in the ConfigMap match
      `infrastructure/temporal/task-queue.md`.
- [ ] Secret rotation state reviewed; production secret references point to the
      external manager, not to the development defaults.
- [ ] ADRs for architectural changes merged (see `CONTRIBUTING.md`), with
      evidence links for AI-assisted work.
- [ ] `docs/testing/edge-case-matrix.json` has ≥210 cases with unique ids.

## Build

- [ ] Images built from the repository root with the generic Dockerfiles;
      image tags match the release tag; SBOM/digest recorded.
- [ ] APK build executed **only** on a self-hosted runner labelled `pico`
      with Unity 6, the PICO Unity SDK and the PICO CLI installed, and only
      when the repository variable `PICO_RUNNER_CONFIGURED=true` enables the
      job. If no such runner is configured, the APK job is skipped — say so in
      the release notes rather than claiming a build happened.
- [ ] APK checksums (`SHA256SUMS`) attached to the release artifact.

## Deploy

- [ ] Namespace, ConfigMap and rendered Secret applied; image tags substituted
      with the release tag before `kubectl apply`.
- [ ] `/api/v1/platform/health` green for all replicas; WebSocket path
      `/api/v1/stream` verified with a real client; no secrets in logs.
- [ ] Grafana dashboards populated; alerts routed to the on-call receiver;
      emergency stop tested in a non-production namespace.
- [ ] Rollback image tag and previous migration version recorded.

## Publish

- [ ] GitHub release created from the annotated tag with APK, checksums and
      reproduction instructions (exact Unity/PICO versions, build command,
      commit SHA).
- [ ] Release notes list what was verified and what was skipped, including the
      honest statement that CI performs Unity **structure validation**, not an
      APK build, unless the PICO runner executed.
