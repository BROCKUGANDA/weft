# WEFT API Reference

Base path: `/api/v1`. Authoritative endpoint table:
`packages/api-contracts/src/index.ts`. Generated OpenAPI:
`packages/api-contracts/openapi.json` (108 operations, 85 paths).

## Authentication

- `POST /auth/sessions` with `{ mode: 'dev', email, displayName? }` for local
  development, or `{ mode: 'oidc', code, redirectUri }` in production.
- Send the returned access token as `Authorization: Bearer <token>`.
- `POST /auth/sessions/refresh`, `POST /auth/sessions/revoke`, `GET /auth/me`.
- Roles: `owner > admin > operator > reviewer > viewer`. `'any'` requires
  authentication only. Role checks are metadata on every controller route.

## Tenant scope

Send `x-organization-id` when you belong to more than one organization. A
resource-level `:orgId` or `:workspaceId` route parameter takes precedence. The
TenantGuard resolves membership; repositories filter by `organization_id`; RLS is the
final layer. Cross-tenant access returns `WEFT-PERM-001` (403).

## Envelopes

Success (single object): `{ "data": T, "correlationId": "req_..." }`.
Success (list): `{ "data": T[], "page": { "cursor"?, "limit", "hasMore" }, "correlationId" }`.
Failure:

```json
{
  "error": {
    "code": "WEFT-PERM-001",
    "message": "Access to another organization is denied",
    "severity": "error",
    "correlationId": "req_01J8...",
    "occurredAt": "2026-11-28T...Z",
    "retryable": false,
    "recovery": "Request the resource within your own organization"
  }
}
```

`x-correlation-id` is echoed on every response. Cursor pagination uses base64url
JSON `{ "a": "<last id>" }`; identifiers are ULID-suffixed so ordering is stable.

## Idempotency

`POST /runs` accepts `idempotencyKey`. The first response is stored per
organization+route+key and replayed verbatim without re-running side effects.
Comments and annotations accept `idempotencyKey` for the same reason.

## Error codes

Authentication `AUTH-001/002/003`; permissions `PERM-001/002`; agent `AGENT-001/002`;
graph `GRAPH-001/002/003`; tools `TOOL-001/002/003`; models `MODEL-001/002/003`;
runs `RUN-001/002/003`; policy `POLICY-001/002`; synchronization `SYNC-001/002`;
data `DATA-001/002`; platform `PLATFORM-001/002`; connector `CONN-001/002`;
evaluation `EVAL-001`; rate limiting `INT-001`. All are declared in
`@weft/shared-types`.

## Endpoint groups

| Group | Representative routes |
| --- | --- |
| auth | `/auth/sessions`, `/auth/me` |
| organizations | `/organizations`, `/organizations/{orgId}/members` |
| workspaces | `/workspaces`, `/workspaces/{id}` |
| missions | `/missions`, `/missions/{id}/plan`, `/missions/templates` |
| agents | `/agents`, `/agents/{id}/versions`, `/agents/{id}/clone`, `/agents/templates` |
| workflows | `/workflows/versions/{id}/validate`, `/publish`, `/export`, `/import`, `/compare` |
| connectors | `/connectors/catalog`, `/{id}/test`, `/{id}/rotate`, `/{id}/revoke` |
| context | `/context/sources`, `/context/query`, `/memory` |
| runs | `/runs`, `/runs/{id}/control`, `/runs/{id}/events`, `/payloads/{id}` |
| traces | `/traces`, `/traces/{id}/export` |
| replays | `/replays/{runId}`, `/checkpoints`, `/branch` |
| evaluations | `/evaluations/suites`, `/runs`, `/runs/{id}/compare` |
| policies | `/policies/current`, `/policies/{id}/activate`, `/policies/emergency-stop` |
| approvals | `/approvals`, `/approvals/{id}/decision` |
| usage | `/usage/summary`, `/usage/records`, `/usage/pricing` |
| collaboration | `/collaboration/sessions`, `/comments`, `/annotations`, `/conflicts`, `/resolve` |
| audit | `/audit`, `/audit/export` |
| platform | `/platform/health`, `/platform/diagnostics` |

## Realtime stream

`WS /api/v1/stream`. Client frames: `subscribe`, `ack`, `ping`, `pong`. Server frames:
`events`, `ack`, `error`, `ping`, `pong`. Reconnect with
`lastAcknowledgedSequence` to replay from the append-only event store. Gaps are
reported with `WEFT-SYNC-001` and duplicates are acknowledged without redelivery.
See `docs/architecture/workflow-event-protocol.md`.
