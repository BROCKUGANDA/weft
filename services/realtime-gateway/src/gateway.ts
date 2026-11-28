/**
 * Gateway core — transport-agnostic so it can be tested with fake sockets and
 * embedded into any WebSocket server (the `ws` wiring lives in index.ts).
 *
 * Protocol: client sends `subscribe` / `ack` / `ping` / `pong`; server sends
 * `events` / `ack` / `error` / `ping` / `pong`. Reconnection resumes from the
 * client's `lastAcknowledgedSequence` out of the EventStore.
 */

import { isNextSequence } from '@weft/event-protocol';
import type { EventEnvelope, ServerFrame } from '@weft/event-protocol';
import { errorFrame, eventsFrame, ackFrame, parseClientFrame, pingFrame, pongFrame, serializeServerFrame } from './frames.ts';
import { SubscriptionRegistry, decideDelivery } from './subscription.ts';
import type { Subscription, SubscriptionCriteria } from './subscription.ts';
import { replaySince } from './resume.ts';
import type { EventStore } from './resume.ts';
import { HeartbeatManager } from './heartbeat.ts';
import type { HeartbeatOptions } from './heartbeat.ts';
import type { AuthenticateFn, Principal, SocketAuthInput } from './auth.ts';
import { acceptAnyNonEmptyToken, extractToken } from './auth.ts';

export interface GatewaySocket {
  /** Sends one serialized server frame. */
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: 'message' | 'close' | 'error', listener: (payload?: unknown) => void): void;
  /** Underlying liveness (false once the peer answered the previous ping). */
  isAlive?(): boolean;
  markAlive?(): void;
  terminate?(): void;
  readonly readyState: number;
}

export interface GatewayOptions {
  eventStore: EventStore;
  authenticate?: AuthenticateFn;
  heartbeat?: HeartbeatOptions;
  heartbeatPing?: (target: GatewaySocket) => void;
}

export const WS_CLOSE_UNAUTHORIZED = 4401;

export class GatewaySession {
  readonly subscription: Subscription;
  private principal: Principal | null;
  private readonly socket: GatewaySocket;
  private readonly gateway: Gateway;

  constructor(
    socket: GatewaySocket,
    gateway: Gateway,
    principal: Principal | null,
    subscription: Subscription,
  ) {
    this.socket = socket;
    this.gateway = gateway;
    this.principal = principal;
    this.subscription = subscription;
  }

  get authorized(): boolean {
    return this.principal !== null;
  }

  sendFrame(frame: ServerFrame): void {
    this.socket.send(serializeServerFrame(frame));
  }

  async handleRaw(data: unknown): Promise<void> {
    let parsed: unknown;
    try {
      parsed = typeof data === 'string' ? JSON.parse(data) : data;
    } catch {
      this.sendFrame(errorFrame('WEFT-SYNC-002', 'Malformed frame: not JSON', false));
      return;
    }
    const frame = parseClientFrame(parsed);
    if (!frame) {
      this.sendFrame(errorFrame('WEFT-SYNC-002', 'Malformed frame: not a protocol client frame', false));
      return;
    }
    switch (frame.kind) {
      case 'subscribe': {
        const criteria: SubscriptionCriteria = {
          runIds: frame.runIds ?? [],
          workspaceIds: frame.workspaceIds ?? [],
        };
        // A subscribe replaces the current subscription set (unsubscribe by
        // subscribing to a narrower/empty set).
        this.subscription.update(criteria);
        // The subscription was registered at socket creation; updating it in
        // place keeps its delivery history and its registry identity aligned.
        await this.resume(criteria, frame.lastAcknowledgedSequence);
        break;
      }
      case 'ack': {
        // Client acknowledges up to `sequence` for a run; the gateway has
        // nothing to prune (append-only store) but answers with a server ack.
        this.sendFrame(ackFrame(frame.sequence));
        break;
      }
      case 'ping':
        this.sendFrame(pongFrame(frame.at));
        break;
      case 'pong':
        this.socket.markAlive?.();
        break;
    }
  }

  private async resume(criteria: SubscriptionCriteria, lastAcknowledgedSequence?: number): Promise<void> {
    if (lastAcknowledgedSequence === undefined) {
      return;
    }
    const replayed: EventEnvelope[] = [];
    for (const runId of criteria.runIds) {
      const events = await replaySince(this.gateway.options.eventStore, runId, lastAcknowledgedSequence);
      for (const event of events) {
        const decision = decideDelivery(this.subscription, event);
        if (decision.deliver) {
          replayed.push(event);
          this.subscription.setLastSent(event.runId!, event.sequence);
        }
      }
    }
    if (replayed.length > 0) {
      const highest = Math.max(...replayed.map((event) => event.sequence));
      this.sendFrame(eventsFrame(replayed));
      this.sendFrame(ackFrame(highest));
    } else {
      this.sendFrame(ackFrame(lastAcknowledgedSequence));
    }
  }
}

export class Gateway {
  readonly registry = new SubscriptionRegistry();
  readonly options: GatewayOptions;
  private readonly sessions = new Map<GatewaySocket, GatewaySession>();
  readonly heartbeats: HeartbeatManager;

  constructor(options: GatewayOptions) {
    this.options = options;
    this.heartbeats = new HeartbeatManager(
      (target) => {
        target.send(serializeServerFrame(pingFrame()));
      },
      {
        intervalMs: options.heartbeat?.intervalMs ?? 30_000,
        maxMissed: options.heartbeat?.maxMissed ?? 2,
      },
    );
  }

  /** Handles a (already-authenticated or not) socket opening. */
  async connect(socket: GatewaySocket, authInput: SocketAuthInput): Promise<GatewaySession> {
    const authenticate = this.options.authenticate ?? acceptAnyNonEmptyToken;
    const token = extractToken(authInput);
    const principal = await authenticate({ ...authInput, token });
    if (!principal) {
      socket.send(serializeServerFrame(errorFrame('WEFT-AUTH-001', 'Unauthorized', false)));
      socket.close(WS_CLOSE_UNAUTHORIZED, 'unauthorized');
      // A rejected session is not registered; nothing can ever be delivered.
      const rejected = new GatewaySession(socket, this, null, this.registry.create({ runIds: [], workspaceIds: [] }));
      return rejected;
    }
    const subscription = this.registry.create({ runIds: [], workspaceIds: [] });
    const session = new GatewaySession(socket, this, principal, subscription);
    this.sessions.set(socket, session);

    socket.on('message', (payload) => {
      void session.handleRaw(payload).catch((error: unknown) => {
        session.sendFrame(errorFrame('WEFT-PLATFORM-001', error instanceof Error ? error.message : String(error), true));
      });
    });
    socket.on('close', () => {
      this.disconnect(socket);
    });
    socket.on('error', () => {
      this.disconnect(socket);
    });
    this.heartbeats.start({
      send: (data) => socket.send(data),
      isAlive: () => socket.isAlive?.() ?? true,
      markAlive: () => socket.markAlive?.(),
      terminate: () => socket.terminate?.(),
    });
    return session;
  }

  disconnect(socket: GatewaySocket): void {
    const session = this.sessions.get(socket);
    if (session) {
      this.registry.remove(session.subscription.id);
      this.sessions.delete(socket);
    }
  }

  /** Fan-out one run event to every interested, authorized subscription. */
  async publish(event: EventEnvelope): Promise<void> {
    const subscribers = this.registry.subscribersFor(event);
    for (const subscription of subscribers) {
      const decision = decideDelivery(subscription, event);
      const session = this.sessions.get(this.socketOf(subscription));
      if (!session) continue;
      if (decision.duplicate) {
        // Duplicate event: acknowledge the client's view without resending.
        session.sendFrame(ackFrame(event.sequence));
        continue;
      }
      if (decision.missing.length > 0) {
        session.sendFrame(
          errorFrame(
            'WEFT-SYNC-001',
            `Sequence gap detected on run ${event.runId}: missing ${decision.missing.join(', ')}. Reconnect with subscribe + lastAcknowledgedSequence to replay.`,
            true,
          ),
        );
      }
      subscription.setLastSent(event.runId!, event.sequence);
      session.sendFrame(eventsFrame([event]));
    }
  }

  private readonly socketBySubscription = new Map<string, GatewaySocket>();

  private socketOf(subscription: Subscription): GatewaySocket {
    const socket = this.socketBySubscription.get(subscription.id);
    if (socket) return socket;
    for (const [candidateSocket, session] of this.sessions) {
      if (session.subscription.id === subscription.id) {
        this.socketBySubscription.set(subscription.id, candidateSocket);
        return candidateSocket;
      }
    }
    throw new Error('subscription without a live socket');
  }

  /** Ordering health check helper (protocol parity with clients). */
  static nextSequenceOk(previous: number | undefined, next: number): boolean {
    return isNextSequence(previous, next);
  }

  close(): void {
    this.heartbeats.stopAll();
    for (const socket of [...this.sessions.keys()]) {
      socket.close(1001, 'gateway shutting down');
      this.disconnect(socket);
    }
  }
}
