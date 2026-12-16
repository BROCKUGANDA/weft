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
import { errorFrame, eventsFrame, ackFrame, parseClientFrame, pingFrame, pongFrame, serializeServerFrame } from './frames.js';
import { SubscriptionRegistry, decideDelivery } from './subscription.js';
import type { Subscription, SubscriptionCriteria } from './subscription.js';
import { replaySince } from './resume.js';
import type { EventStore } from './resume.js';
import { HeartbeatManager } from './heartbeat.js';
import type { HeartbeatOptions } from './heartbeat.js';
import type { AuthenticateFn, Principal, SocketAuthInput } from './auth.js';
import { extractToken } from './auth.js';
import type { HeartbeatTarget } from './heartbeat.js';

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
  /** Required in production wiring: without it every connect is rejected. */
  authenticate?: AuthenticateFn;
  /**
   * Optional subscription authorization override. Without it, the default
   * enforcement applies: workspace subscriptions require the workspace to be
   * in `principal.workspaceIds`, and run subscriptions require the run to
   * resolve inside the principal's organization.
   */
  authorizeSubscription?: (
    principal: Principal,
    criteria: SubscriptionCriteria,
  ) => Promise<boolean> | boolean;
  heartbeat?: HeartbeatOptions;
  heartbeatPing?: (target: GatewaySocket) => void;
}

export const WS_CLOSE_UNAUTHORIZED = 4401;

export class GatewaySession {
  readonly subscription: Subscription;
  private principalValue: Principal | null;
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
    this.principalValue = principal;
    this.subscription = subscription;
  }

  get authorized(): boolean {
    return this.principalValue !== null;
  }

  get principal(): Principal | null {
    return this.principalValue;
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
        const allowed = await this.gateway.authorizeSubscription(this.principalValue, criteria);
        if (!allowed) {
          this.sendFrame(
            errorFrame('WEFT-PERM-001', 'Subscription denied for this principal', false),
          );
          return;
        }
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
        this.sendFrame(ackFrame(frame.runId, frame.sequence));
        break;
      }
      case 'ping':
        this.sendFrame(pongFrame(frame.at));
        break;
      case 'pong':
        this.gateway.noteHeartbeat(this.socket);
        this.socket.markAlive?.();
        break;
    }
  }

  private async resume(criteria: SubscriptionCriteria, lastAcknowledgedSequence?: number): Promise<void> {
    if (lastAcknowledgedSequence === undefined) {
      return;
    }
    const organizationId = this.principalValue?.organizationId ?? '';
    const replayed: EventEnvelope[] = [];
    const seen = new Set<string>();
    const collect = (events: EventEnvelope[]) => {
      for (const event of events) {
        if (seen.has(event.eventId)) continue;
        const decision = decideDelivery(this.subscription, event);
        if (decision.deliver) {
          seen.add(event.eventId);
          replayed.push(event);
          this.subscription.setLastSent(event.runId!, event.sequence);
        }
      }
    };
    for (const runId of criteria.runIds) {
      collect(
        await replaySince(this.gateway.options.eventStore, runId, organizationId, lastAcknowledgedSequence),
      );
    }
    for (const workspaceId of criteria.workspaceIds) {
      collect(
        await this.gateway.options.eventStore.eventsForWorkspace(
          organizationId,
          workspaceId,
          lastAcknowledgedSequence,
        ),
      );
    }
    replayed.sort(
      (a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.sequence - b.sequence,
    );
    if (replayed.length > 0) {
      this.sendFrame(eventsFrame(replayed));
      const highestByRun = new Map<string, number>();
      for (const event of replayed) {
        if (!event.runId) continue;
        highestByRun.set(event.runId, Math.max(highestByRun.get(event.runId) ?? 0, event.sequence));
      }
      for (const [runId, sequence] of highestByRun) {
        this.sendFrame(ackFrame(runId, sequence));
      }
    } else {
      this.sendFrame(ackFrame(criteria.runIds[0] ?? '', lastAcknowledgedSequence));
    }
  }
}

export class Gateway {
  readonly registry = new SubscriptionRegistry();
  readonly options: GatewayOptions;
  private readonly sessions = new Map<GatewaySocket, GatewaySession>();
  private readonly heartbeatTargets = new Map<GatewaySocket, HeartbeatTarget>();
  private droppedCrossOrgCount = 0;
  private warnedNoAuth = false;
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

  /**
   * Decides whether a principal may subscribe to the given criteria.
   * Injected `authorizeSubscription` wins; otherwise the default below.
   */
  async authorizeSubscription(
    principal: Principal | null,
    criteria: SubscriptionCriteria,
  ): Promise<boolean> {
    if (!principal) return false;
    if (this.options.authorizeSubscription) {
      return this.options.authorizeSubscription(principal, criteria);
    }
    if (criteria.runIds.length === 0 && criteria.workspaceIds.length === 0) return true;
    if (criteria.workspaceIds.length > 0) {
      if (principal.workspaceIds.length === 0) return false;
      if (criteria.workspaceIds.some((ws) => !principal.workspaceIds.includes(ws))) return false;
    }
    for (const runId of criteria.runIds) {
      const events = await this.options.eventStore.eventsForRun(runId, principal.organizationId, 0);
      if (events.length === 0) return false;
    }
    return true;
  }

  /** Records a client pong against the socket's heartbeat target. */
  noteHeartbeat(socket: GatewaySocket): void {
    const target = this.heartbeatTargets.get(socket);
    if (target) this.heartbeats.markSeen(target);
  }

  /** Handles a (already-authenticated or not) socket opening. */
  async connect(socket: GatewaySocket, authInput: SocketAuthInput): Promise<GatewaySession> {
    const authenticate = this.options.authenticate;
    let principal: Principal | null = null;
    if (!authenticate) {
      // Fail closed: without an authenticator every connect is rejected.
      if (!this.warnedNoAuth) {
        this.warnedNoAuth = true;
        console.warn('[weft-gateway] no authenticate configured; rejecting all connections');
      }
    } else {
      const token = extractToken(authInput);
      principal = await authenticate({ ...authInput, token });
    }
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
    const heartbeatTarget: HeartbeatTarget = {
      send: (data) => socket.send(data),
      isAlive: () => socket.isAlive?.() ?? true,
      markAlive: () => socket.markAlive?.(),
      terminate: () => socket.terminate?.(),
    };
    this.heartbeatTargets.set(socket, heartbeatTarget);
    this.heartbeats.start(heartbeatTarget);
    return session;
  }

  /** Live counts for health reporting (in-process gateway stats). */
  stats(): { sessions: number; subscriptions: number; droppedCrossOrg: number } {
    return {
      sessions: this.sessions.size,
      subscriptions: this.registry.count,
      droppedCrossOrg: this.droppedCrossOrgCount,
    };
  }

  disconnect(socket: GatewaySocket): void {
    const target = this.heartbeatTargets.get(socket);
    if (target) {
      this.heartbeats.stop(target);
      this.heartbeatTargets.delete(socket);
    }
    const session = this.sessions.get(socket);
    if (session) {
      this.registry.remove(session.subscription.id);
      this.sessions.delete(socket);
      this.socketBySubscription.delete(session.subscription.id);
    }
  }

  /** Fan-out one run event to every interested, authorized subscription. */
  async publish(event: EventEnvelope): Promise<void> {
    const subscribers = this.registry.subscribersFor(event);
    for (const subscription of subscribers) {
      const decision = decideDelivery(subscription, event);
      const session = this.sessions.get(this.socketOf(subscription));
      if (!session) continue;
      // Principal enforcement: an event from another organization is dropped
      // (and counted) even if the subscription criteria happen to match.
      if (
        session.principal &&
        event.organizationId &&
        session.principal.organizationId !== event.organizationId
      ) {
        this.droppedCrossOrgCount += 1;
        continue;
      }
      if (decision.duplicate) {
        // Duplicate event: acknowledge the client's view without resending.
        session.sendFrame(ackFrame(event.runId ?? '', event.sequence));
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
