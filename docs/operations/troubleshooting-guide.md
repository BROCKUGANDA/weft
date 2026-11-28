# Troubleshooting Guide

## Startup and environment

| Symptom | Check |
| --- | --- |
| `npm install` fails with ENOSPC | Free disk space or relocate `node_modules` to a volume with capacity (a Windows junction can be used; verify npm completes) |
| `Cannot find module rxjs/operators` | A partial install left a package directory without `package.json`; remove that directory and reinstall |
| `Cannot find module './ids.js'` in a test | Jest needs the `moduleNameMapper` entry in `services/core-api/package.json` that strips `.js` from relative TS imports |
| `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX: parameter property` | Node type stripping cannot compile constructor parameter properties; declare the field and assign in the constructor |
| `Nest can't resolve dependencies of X` | The provider must be exported from its module and that module imported where it is used |
| `python -m pytest` import error | Activate the service venv and install with `pip install -e '.[dev]'` |

## Runtime

| Symptom | Meaning / action |
| --- | --- |
| `WEFT-AUTH-001` | Missing bearer token. Use dev sign-in locally or refresh the OIDC session |
| `WEFT-AUTH-002/003` | Invalid/expired token; sign in again or refresh |
| `WEFT-PERM-001` | Cross-tenant access; check `x-organization-id` |
| `WEFT-PERM-002` | Role too low for the endpoint |
| `WEFT-GRAPH-001` | Invalid workflow graph; read `error.details.issues` and highlight the reported node/edge |
| `WEFT-TOOL-002` | Connector credential expired/revoked; re-authorize the connector |
| `WEFT-POLICY-001` | Operation blocked by policy or approval fingerprint mismatch; re-request approval for the exact operation |
| `WEFT-SYNC-001` | Stale revision or event sequence gap; reload and re-apply, or reconnect the stream with last acknowledged sequence |
| `WEFT-PLATFORM-001` | Backend dependency unavailable; check the API `/platform/health` response |

## Spatial client

| Symptom | Check |
| --- | --- |
| Project opens but PICO SDK unavailable | Expected until the verified SDK is promoted from `weftPendingDependencies` (see emulator guide) |
| Scenes missing | Run `Weft → Build → Generate All Scenes`; they are generated, not committed |
| No execution animation | Events are not arriving; check the WebSocket connection and `/runs/{id}/events`. Decorative animation is deliberately absent |
| "FROZEN VIEW" badge | Visualization is paused; backend execution may still be live |
| Panels overlap | Use Panel Manager dock action / ColliderService; do not edit panel transforms by hand |

## Verification and evidence

`node scripts/verify.mjs` prints PASS/FAIL/SKIP per check. A SKIP for live services is
expected when nothing listens on the service ports. Contract, glyph and edge-matrix
checks never skip. Always include the relevant error correlation id when reporting a
failure; never paste tokens or private payloads into an issue.
