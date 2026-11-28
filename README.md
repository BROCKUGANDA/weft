# WEFT

**The Spatial Operating System for Human-Governed AI Teams.**

WEFT turns multi-agent AI systems into spatially understandable, physically manipulable
environments. Users design agent teams, convert objectives into executable workflows,
connect real tools, define governance boundaries, run authorized workflows, inspect
actual tool outputs, replay complete runs and evaluate configurations against each other.

> *Make intelligence tangible. Make autonomy observable. Make every consequential action governable.*

---

## Monorepo layout

```
weft/
├── apps/
│   ├── weft-spatial/      # Unity 6 + PICO OS 6 spatial client (primary competition artifact)
│   └── weft-studio/       # Next.js companion console
├── services/
│   ├── core-api/          # NestJS control plane (authoritative state)
│   ├── agent-runtime/     # Python agent/model/tool execution runtime
│   ├── workflow-engine/   # Temporal workflows + activities
│   ├── connector-runtime/ # Typed tool execution sandbox
│   ├── evaluation-service/# Evaluation suites, adversarial cases, comparisons
│   └── realtime-gateway/  # WebSocket event fan-out
├── packages/
│   ├── api-contracts/     # OpenAPI + REST contract definitions
│   ├── shared-types/      # Canonical domain types (single source of truth)
│   ├── validation-schemas/# Zod schemas mirroring shared-types
│   ├── design-tokens/     # WEFT Obsidian Loom tokens (TS + JSON + CSS vars)
│   ├── glyph-assets/      # Original glyph family (SVG sources + manifest)
│   └── event-protocol/    # Versioned execution event envelopes
├── infrastructure/        # docker, database, temporal, monitoring, deployment, secrets
├── data/                  # demo missions, fixtures, safe tool fixtures, sample traces
├── docs/                  # product, architecture, api, design, security, testing, submission
├── scripts/
└── .github/workflows/
```

## Prerequisites

| Tool | Version | Purpose |
| --- | --- | --- |
| Node.js | >= 20 | API, studio, shared packages |
| Python | >= 3.12 | Agent runtime, evaluation service |
| Unity | 6.x | Spatial client |
| PICO Unity SDK | latest compatible release | XR integration |
| PICO CLI | latest | Build/install into the PICO emulator |
| PostgreSQL | 16+ with `pgvector` | Primary datastore + vector layer |
| Redis | 7+ | Cache, presence, rate limiting |
| Temporal | 1.24+ | Durable orchestration |
| Docker | 24+ | Local service orchestration |

## Quick start

```bash
npm install
npm run build
npm test
```

Service-specific instructions live in each service README and in `docs/operations/`.

## Documentation

- Product: [`docs/product/`](docs/product)
- Architecture: [`docs/architecture/`](docs/architecture)
- API: [`docs/api/`](docs/api)
- Design system: [`docs/design-system/`](docs/design-system)
- Spatial UX: [`docs/spatial-ux/`](docs/spatial-ux)
- Security: [`docs/security/`](docs/security)
- Testing: [`docs/testing/`](docs/testing)
- Submission: [`docs/submission/`](docs/submission)

## License

See [LICENSE](LICENSE). All brand assets and glyph geometry in this repository are original
work created for WEFT and are not derived from third-party icon libraries.
