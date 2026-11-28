# WEFT Realtime Gateway

WebSocket fan-out for the versioned WEFT execution event protocol. Path:
`/api/v1/stream`. The gateway is transport-agnostic (`Gateway`) with a `ws` adapter
in `index.ts`, so it can be embedded in another server or tested with fake sockets.

## Protocol

Client frames: `subscribe`, `ack`, `ping`, `pong`.
Server frames: `events`, `ack`, `error`, `ping`, `pong`.
All frames are validated through the zod schemas in `@weft/event-protocol`.

- Subscriptions match by `runIds` and/or `workspaceIds`.
- Duplicates are acknowledged without redelivery.
- Sequence gaps produce `WEFT-SYNC-001` with the missing ranges and instructions to
  reconnect with `lastAcknowledgedSequence`.
- Reconnect replays from the append-only `EventStore` (`InMemoryEventStore` or
  `PostgresEventStore`).
- Unauthenticated sockets are rejected with `WEFT-AUTH-001` and close code 4401
  before they are registered; they can never receive events.

```ts
import { createGateway } from '@weft/realtime-gateway';
const gateway = createGateway({ eventStore, authenticate: verifyToken });
await gateway.attach(httpServer);
await gateway.publish(eventEnvelope);
```

`npm run typecheck -w services/realtime-gateway` and
`npm test -w services/realtime-gateway` (8 offline tests) verify the behaviour.
