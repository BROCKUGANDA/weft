# WEFT Studio

The web console for **WEFT — the spatial operating system for human-governed AI teams**.
Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS v4.

## Design system wiring (single source of truth)

Nothing in `src/` hand-copies a color, size or duration:

- `scripts/sync-tokens.mjs` reads `packages/design-tokens/src/tokens.json` and generates
  - `src/app/tokens.css` (imported by `globals.css`; also emitted to `src/styles/tokens.css` for tooling),
  - `src/lib/theme-names.generated.ts` (theme list — three themes),
  - `src/components/glyph/glyphs.generated.ts` (inline SVG markup of every glyph in `packages/glyph-assets/assets`, so the browser never needs `node:fs`).
- `src/app/globals.css` maps the generated CSS variables into Tailwind v4 via `@theme inline`, so utilities
  like `bg-surface`, `text-text-secondary`, `border-border`, `rounded-lg`, `ease-standard` and the
  `type-*` typography utilities all resolve to tokens at runtime.
- The three themes (Obsidian Loom, Porcelain Studio, Nocturne Contrast) switch through a
  `data-theme` attribute on `<html>`, persisted in localStorage and applied pre-hydration by an
  inline bootstrap script (no flash, no broken object identity).
- Icons are the original WEFT glyph family via `<Glyph name="agents/research" />`. No icon libraries.

Run `npm run sync-tokens` after touching tokens.

## Data layer (contract-first)

- `src/lib/api/routes.ts` — every URL is built from `@weft/api-contracts`' endpoint table; calling an
  unlisted route throws.
- `src/lib/api/client.ts` — fetch wrapper that:
  - sends a per-request correlation id (`X-Correlation-Id`) and the bearer token,
  - parses the canonical `ApiSuccess` / `ApiFailure` envelopes (failures validated against
    `@weft/validation-schemas`' `errorResponseSchema`) and throws typed `WeftApiError`s carrying
    `code`, `retryable`, `recovery` and the correlation id,
  - retries idempotent requests only when the error is retryable or the network failed,
  - reports connectivity to `src/lib/connectivity.ts` — the shell renders **Backend unavailable**
    states (with retry) instead of fake rows; offline surfaces show the correlation id,
  - in demo mode (`NEXT_PUBLIC_WEFT_DEMO_MODE=true`) serves `src/demo/` fixtures, every screen
    labeled **Demo fixture**. E2E route interception is labeled through the `X-Weft-Fixture: demo`
    response header, which the client detects and surfaces the same way.
- `src/lib/api/queries.ts` — TanStack Query hooks per endpoint group, plus mutations.

## Auth

`src/lib/auth/session-context.tsx` implements the OIDC redirect placeholder wired to the real
endpoints: `POST /auth/sessions` (code exchange), `POST /auth/sessions/refresh`,
`POST /auth/sessions/revoke`, `GET /auth/me`. Access tokens stay in memory; refresh tokens live in
`sessionStorage` only. Role gating (`owner > admin > operator > reviewer > viewer`) drives honest
permission states (disabled controls explain the required role).

## Editing discipline

- **Missions** plan in seven named stages (`PlanningStageList`) — never fabricated percentages.
- **Workflow editor** refuses incompatible connections with a reason string
  (`ConnectionValidator.validateConnection` → toast + `ValidationPanel`), validates graphs
  client-side (`inspectGraph`) and saves new immutable versions.
- **Agent editor** validates the whole config against the platform zod schema before saving a draft
  version; publishing requires admin.
- **Unsaved changes** block in-shell navigation with a confirm dialog and `beforeunload`.
- **Conflict detection** (`lib/sync/revision.ts`) distinguishes `clean / pending_sync / stale / conflict`
  — the console never silently overwrites a newer server revision.
- Empty states are per-context with purpose glyphs; error boundaries wrap pages and sections.

## Scripts

```bash
npm run sync-tokens   # regenerate tokens.css / theme names / glyph registry
npm run dev           # next dev
npm run typecheck     # tsc --noEmit
npm run test          # vitest unit tests
npm run test:e2e      # playwright (route-intercepted API fixtures)
```

## Environment

Copy `.env.example` to `.env.local`:

- `NEXT_PUBLIC_WEFT_API_BASE` — base URL of the WEFT API (required for live mode).
- `NEXT_PUBLIC_WEFT_DEMO_MODE` — `true` serves labeled fixtures, no backend needed.
- `NEXT_PUBLIC_OIDC_AUTHORIZATION_ENDPOINT` / `NEXT_PUBLIC_OIDC_CLIENT_ID` — OIDC redirect target.
- `NEXT_PUBLIC_TELEMETRY_DSN` — optional Sentry-style error reporting hook.

## Known gaps

- Root `npm install` had not been run for the web workspace; `next`, `react`, `tailwindcss`,
  `@tanstack/react-query` and the test deps must be installed before `typecheck`/`test`/`e2e`
  resolve their modules (code is written against their stable APIs).
- The REST contract has no notification listing endpoint; the notifications page renders labeled
  fixtures in demo mode and explains the stream-based delivery in live mode.
- Workflow versions are immutable, so the editor's conflict tracking is per save (draft versions),
  not per in-place revision.
- `WorkflowDefinition`, `ReplayTimeline`, `EvaluationComparison`, `Health` and a few other response
  payloads that the contract names but `@weft/shared-types` does not declare are mirrored in
  `src/lib/api/domain.ts` for upstreaming.
