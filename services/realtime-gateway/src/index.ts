/**
 * @weft/realtime-gateway — WebSocket event fan-out on `/api/v1/stream`.
 *
 * `createGateway({ eventStore, authenticate })` returns a transport-agnostic
 * gateway; `attach(httpServer)` wires it to an HTTP server with `ws`
 * (imported lazily so tests and typecheck run without the dependency, and so
 * core-api can embed the gateway with its own ws instance if preferred).
 *
 * Frames are exactly `@weft/event-protocol`'s client/server frames.
 */

import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Gateway } from './gateway.js';
import type { GatewayOptions, GatewaySocket } from './gateway.js';
import { InMemoryEventStore, PostgresEventStore, replaySince } from './resume.js';
import type { EventStore } from './resume.js';
import { SubscriptionRegistry } from './subscription.js';
import { HeartbeatManager } from './heartbeat.js';
import { acceptAnyNonEmptyToken, extractToken, UNAUTHORIZED_FRAME } from './auth.js';
import type { AuthenticateFn, Principal, SocketAuthInput } from './auth.js';
import { ackFrame, errorFrame, eventsFrame, parseClientFrame, pingFrame, pongFrame, serializeServerFrame } from './frames.js';
import { WS_CLOSE_UNAUTHORIZED } from './gateway.js';

export const STREAM_PATH = '/api/v1/stream';

export interface CreatedGateway extends Gateway {
  /** Wires the gateway to an HTTP server (uses `ws`). */
  attach(server: { on(event: 'upgrade', listener: (request: IncomingMessage, socket: Duplex, head: Buffer) => void): void }): Promise<void>;
  /** Adapts an already-accepted raw ws socket (for custom wiring). */
  handleRawSocket(raw: unknown, request: IncomingMessage): Promise<void>;
  close(): void;
}

export function createGateway(options: GatewayOptions): CreatedGateway {
  const gateway = new Gateway(options) as CreatedGateway;

  gateway.attach = async (server) => {
    const moduleName = 'ws';
    const wsModule = (await import(moduleName)) as {
      WebSocketServer: new (options: { noServer: true }) => {
        handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, callback: (ws: unknown) => void): void;
      };
      WebSocket: new (socket: unknown, protocol?: unknown, extensions?: unknown) => unknown;
    };
    const wss = new wsModule.WebSocketServer({ noServer: true });
    server.on('upgrade', (request, socket, head) => {
      const path = request.url?.split('?')[0] ?? '';
      if (path !== STREAM_PATH) return;
      wss.handleUpgrade(request, socket, head, (raw) => {
        void gateway.handleRawSocket(raw, request);
      });
    });
  };

  gateway.handleRawSocket = async (raw: unknown, request: IncomingMessage) => {
    const socket = adaptRawSocket(raw);
    await gateway.connect(socket, {
      token: request.url ? new URL(request.url, 'http://localhost').searchParams.get('token') ?? undefined : undefined,
      headers: request.headers as Record<string, string | string[] | undefined>,
      path: request.url,
    });
  };

  return gateway;
}

/** Minimal structural adapter around a `ws.WebSocket` instance. */
function adaptRawSocket(raw: unknown): GatewaySocket {
  const ws = raw as {
    send(data: string): void;
    close(code?: number, reason?: string): void;
    on(event: string, listener: (payload?: unknown) => void): void;
    terminate(): void;
    readyState: number;
  };
  let alive = true;
  ws.on('pong', () => {
    alive = true;
  });
  return {
    send: (data: string) => ws.send(data),
    close: (code, reason) => ws.close(code, reason),
    on: (event, listener) => {
      ws.on(event, listener as never);
    },
    isAlive: () => alive,
    markAlive: () => {
      alive = true;
    },
    terminate: () => ws.terminate(),
    readyState: ws.readyState,
  };
}

export {
  Gateway,
  GatewaySession,
  WS_CLOSE_UNAUTHORIZED,
} from './gateway.js';
export type { GatewayOptions, GatewaySocket } from './gateway.js';
export { SubscriptionRegistry, Subscription, decideDelivery } from './subscription.js';
export type { SubscriptionCriteria, DeliveryDecision } from './subscription.js';
export { InMemoryEventStore, PostgresEventStore, replaySince } from './resume.js';
export type { EventStore, QueryablePool } from './resume.js';
export { HeartbeatManager } from './heartbeat.js';
export type { HeartbeatOptions } from './heartbeat.js';
export { acceptAnyNonEmptyToken, createEnvTokenAuthenticator, extractToken, UNAUTHORIZED_FRAME } from './auth.js';
export { createStandaloneServer, startStandaloneGateway, type StandaloneGateway } from './server.js';
export type { AuthenticateFn, Principal, SocketAuthInput } from './auth.js';
export {
  ackFrame,
  errorFrame,
  eventsFrame,
  parseClientFrame,
  pingFrame,
  pongFrame,
  serializeServerFrame,
} from './frames.js';
export type { ClientFrame, ServerFrame, EventEnvelope } from '@weft/event-protocol';
