# ADR 0003 — Python for model execution, NestJS for control

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `services/agent-runtime`, `services/core-api`

---

## Context

WEFT has two very different jobs:

**Control** — serving a REST contract, resolving tenancy, enforcing role
requirements, paging, rate limiting, idempotency, audit persistence. This is
request/response, latency-sensitive, mostly I/O, and benefits from a
framework with strong typing, dependency injection and structured validation.

**Execution** — calling models, parsing their responses, running tool
loops, doing retrieval, scoring evaluations, streaming traces. This is
numerically and textually messy, benefits enormously from a mature ML
ecosystem, and has to be fast to iterate on.

Doing both in one language forces one of the two to be served badly. Doing
both in separate languages is possible but doubles the vocabulary surface —
which ADR 0002 then has to manage.

The obvious candidates for the execution language were Python, TypeScript and
Rust.

| Language | For | Against |
| --- | --- | --- |
| Python | The dominant ecosystem for model providers, evaluation harnesses, embeddings, vector search. The code that talks to models is mostly the code that already exists in the world. | Type errors surface at runtime. Dynamic imports are a fact of life. |
| TypeScript | One vocabulary across the platform; `zod` validation; isomorphic with the clients. | The evaluation and model ecosystem is thinner. `structuredClone` and `fetch` exist, but the provider SDKs are uneven. |
| Rust | Performance and a strong type system. | Enormous implementation cost for the model ecosystem; slow iteration for an interface that changes weekly. |

## Decision

**Python executes models. TypeScript (NestJS) controls the platform.**

### The split

| Concern | Component | Language |
| --- | --- | --- |
| REST contract, tenancy, roles, paging, rate limiting, idempotency | `services/core-api` | TypeScript / NestJS 11 |
| Audit persistence, the repository layer, the append-only guarantee | `services/core-api` | TypeScript |
| Mission planning | `services/agent-runtime` | Python |
| Tool registry and the invocation pipeline | `services/agent-runtime` | Python |
| The policy engine, injection scanning, redaction | `services/agent-runtime` | Python |
| The agent loop, the tool loop, budgets, output validation | `services/agent-runtime` | Python |
| Retrieval, chunking, BM25 scoring | `services/agent-runtime` | Python |
| The evaluation engine and the scenario transforms | `services/agent-runtime` | Python |
| Provider adapters and pricing | `services/agent-runtime` | Python |
| The realtime gateway | `services/realtime-gateway` | TypeScript |
| The Studio console | `apps/weft-studio` | TypeScript / Next.js 15 |

### The rules that keep the boundary clean

1. **The vocabulary is mirrored, never invented.** The Python runtime reads
   the same identifiers, enums and error codes as the TypeScript services
   (ADR 0002). `vocabulary.py` and `ids.py` are the only files permitted to
   hold a copy.
2. **The boundary is HTTP, with envelopes.** The runtime returns
   `{ data, correlationId }` on success and `{ error: {...} }` on failure —
   the same envelopes the TypeScript services use, so a client cannot tell
   which service answered.
3. **The runtime is not the system of record.** It computes and returns; the
   Core API persists. A run's durable state lives in PostgreSQL, not in the
   runtime's memory.
4. **The runtime is fully offline-capable.** The `simulation` provider needs
   no credential and no network, so the whole execution path — planning,
   tools, retrieval, evaluation — is testable with no external service.

### What the Python side actually gets

`services/agent-runtime/pyproject.toml` declares `fastapi`, `uvicorn`,
`pydantic`, `pydantic-settings`, `httpx`, `PyYAML`, `structlog` and
`tenacity`. The runtime is a FastAPI application with eight routes and a
fully offline test suite.

## Consequences

### Positive

- The model-facing code uses the libraries the model ecosystem already
  ships, rather than re-implementations.
- The evaluation engine, which is the most research-shaped part of the
  platform, is written in the language it is easiest to iterate on.
- The control plane keeps the type safety and the framework support that
  make a 108-operation contract maintainable.
- The runtime's dependency list is small and its offline path is complete,
  so its tests need no external service.

### Negative

- **Two type systems.** The Python mirror of the vocabulary is a copy, and
  copies drift (ADR 0002).
- **Two deployment units.** Two Python and Node process types, two health
  check scripts, two sets of observability configuration.
- **Two failure surfaces.** A malformed envelope crossing the boundary has
  to be handled on both sides.
- **The Python runtime's type errors are runtime errors.** Pydantic's
  validation at the boundary is the mitigation, and it is applied
  consistently.

### Neutral

The two services share no code. The shared artefact is the *contract*, held
in `packages/`.

## Verification status

**The boundary is implemented on both sides. It has never been exercised
across the two services.**

- `services/core-api` exists with its guards, middleware, interceptors,
  filters, errors, repositories and three domain modules. It has **no
  `main.ts` and no `app.module.ts`**, so it cannot be started as it stands.
- `services/agent-runtime` exists with its full pipeline, eight HTTP routes,
  six tools, nine evaluation scenarios and eight test modules. Its tests
  were **not** executed here.
- **The HTTP boundary between the two services was never crossed.** No
  request was made from the Core API to the agent runtime, or the reverse.
- The claim that the two services produce identical envelopes is supported
  by reading both sides — `ApiSuccess`/`ApiFailure` in
  `packages/shared-types/src/index.ts`, `ok()`/`paged()` in
  `services/core-api/src/common/pagination.ts`, and the `{"data": ...,
  "correlationId": ...}` responses in `services/agent-runtime/src/agent_runtime/main.py`.
  It was not observed at runtime.
