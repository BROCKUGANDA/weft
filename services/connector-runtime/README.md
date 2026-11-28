# WEFT Connector Runtime

Typed, sandboxed tool execution. The runtime is the only place a WEFT tool body runs.

## Gate pipeline

`resolve → authorize → input schema → sandbox scan → approval → timeout → redaction → output schema → audit`

- **Permissions**: the caller supplies an explicit allowlist and maximum execution level.
  A tool above that ceiling is denied with `WEFT-POLICY-001`.
- **Approval**: tools classified `medium`/`high`/`critical` risk or `review`/`execute`
  level return `waiting_for_approval` without calling the handler. An approval is
  bound to a deterministic fingerprint of the exact input; a mismatched fingerprint
  is rejected.
- **Sandbox**: no shell commands, no secret-named input fields, no unreviewed egress
  hosts, size caps, and hard timeouts. Output is redacted before it reaches an agent.
- **Schemas**: a minimal JSON Schema validator checks both inputs and outputs so a
  malformed provider response cannot masquerade as a successful tool call.

```ts
import { ToolExecutor, ToolRegistry } from '@weft/connector-runtime';

const registry = new ToolRegistry();
registry.register(definition);           // tool id, schemas, risk, level, timeout
const executor = new ToolExecutor(registry);
executor.registerHandler(definition.id, async (input) => ({ summary: '...' }));
const result = await executor.execute({ toolId: definition.id, input, permission }, context);
```

Run `npm run typecheck -w services/connector-runtime` and
`npm test -w services/connector-runtime` (13 offline tests).
