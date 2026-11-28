---
name: Feature request
about: Propose a capability in WEFT's canonical vocabulary
title: "feat(): "
labels: enhancement
assignees: ""
---

## Problem

<!-- What user or system problem does this solve? -->

## Proposed behaviour

<!-- Describe the observable behaviour, not an implementation. -->

## Contract impact

Which canonical package owns this change?

- [ ] `@weft/shared-types` (identifiers, enums, domain shapes)
- [ ] `@weft/validation-schemas`
- [ ] `@weft/event-protocol` (events, WebSocket frames, sequence rules)
- [ ] `@weft/api-contracts` (REST endpoint table + generated OpenAPI)
- [ ] `@weft/design-tokens`
- [ ] `@weft/glyph-assets`

No component may invent its own identifier format, enum value, API response
shape or design token. If a new one is needed, name the package change and the
regeneration step (`make openapi` / `make glyphs`).

## ADR required?

- [ ] Yes — affects trust boundary, contract, persistence, task-queue routing or deployment topology
- [ ] No — explain why:

## Acceptance criteria

- [ ] Tests run without external services
- [ ] `make verify` passes (or skips are documented)
- [ ] Evidence of verification attached
