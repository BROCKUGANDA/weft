# Release checklist

Run before tagging `vX.Y.Z`. Anything that cannot be checked is recorded as
SKIP-BLOCKED in [`verification-ledger.md`](verification-ledger.md) — never
upgraded to a pass by assertion.

## Gates (must pass)

- [ ] `node scripts/verify.mjs --strict` green on a clean tree
      (`git status` clean except ledger updates).
- [ ] CI green on the release commit, including `vocabulary-parity`, `studio`,
      `security`, `docker-build` and `provisioned-smoke` jobs.
- [ ] Python suite green (`services/agent-runtime` venv, `pytest -q`).
- [ ] Drift checks green: OpenAPI, glyphs (incl. inert-markup assertion),
      vocabulary parity, edge matrix `--strict` (229 cases), YAML.
- [ ] Unity structure check green incl. the README contradiction guard
      (structure only — never present it as an APK build).
- [ ] Studio Playwright e2e result recorded in the ledger (pass, or the
      concrete failure with error context attached).
- [ ] Secret sweep clean: `git grep` for key-shaped strings
      (`AIza…`, `sk_live…`, bearer tokens, private keys) over tracked files;
      `providers.yaml` ships every non-simulation provider `enabled: false`.
- [ ] `docs/operations/verification-ledger.md` has a Phase/final section with
      per-subsystem PASS / SKIP-BLOCKED rows for this release.
- [ ] Docs counts agree with reality (edge-matrix cases, glyph count, test
      counts cited in `docs/submission/devpost-submission.md`).

## Tagging (`release.yml`)

- [ ] Tag is `vMAJOR.MINOR.PATCH`.
- [ ] `publish-images` pushes and **cosign-signs** core-api, realtime-gateway,
      agent-runtime and studio images; `cosign verify` spot-check passes.
- [ ] `sbom` job attaches `sbom.spdx.json` to the GitHub release.
- [ ] `build-apk` runs only if a self-hosted `pico` runner exists
      (`PICO_RUNNER_CONFIGURED=true`); otherwise the release notes say the APK
      was not built — no placeholder artifacts.

## Known environment gaps to re-state in release notes

- PICO SDK promotion, `packages-lock.json` generation, APK build, Unity
  EditMode/PlayMode tests and emulator evidence require a Unity 6 editor and
  the verified PICO SDK (human confirmation per
  `apps/weft-spatial/README.md` §3).
- Docker compose stack (migrations + seed on a developer host) requires a
  Docker host; CI provisioned-smoke covers migrations/RLS/Temporal instead.
- Gemini pricing entry for `gemini-3.8-flash` must gain a successor entry
  before the scheduled 2027-01-01 price rise (see `models.json` source note).
