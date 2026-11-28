## What changed

<!-- One paragraph. Reference the issue. -->

## Contract check

- [ ] No new identifier / enum / endpoint / design token was invented outside `packages/`
- [ ] `make openapi` and/or `make glyphs` run if a canonical source changed
- [ ] ADR linked (required for trust boundary, contract, schema, queue routing or topology changes)

## Verification evidence

| Check | Result | Evidence |
| --- | --- | --- |
| `make verify` | PASS / FAIL / SKIP | <paste summary or link CI run> |
| CI workflow run | PASS / FAIL | <link> |
| Unity APK build | N/A / runner built | <link or note that CI only validates structure> |

List every skipped check and why. Do not describe a skipped check as passed.

## Deployment / operations impact

- [ ] No impact
- [ ] Config, ports, profiles or manifests changed — describe below

<!-- Describe migration steps, task queue changes or secret rotation requirements. -->
