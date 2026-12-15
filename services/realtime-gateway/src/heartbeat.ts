/**
 * Heartbeat — server pings on an interval and terminates sockets that stay
 * silent past the missed-ping budget. Liveness is tracked by `lastSeen`
 * timestamps (updated via `markSeen` when the client answers); the tick
 * itself only sends pings.
 */

export interface HeartbeatTarget {
  /** Send a server frame payload (already serialized). */
  send(data: string): void;
  isAlive(): boolean;
  markAlive(): void;
  terminate(): void;
}

export interface HeartbeatOptions {
  intervalMs?: number;
  /** Terminates the socket after this many unanswered ping intervals. */
  maxMissed?: number;
}

export class HeartbeatManager {
  private readonly timers = new Map<HeartbeatTarget, ReturnType<typeof setInterval>>();
  private readonly lastSeen = new Map<HeartbeatTarget, number>();
  private readonly missed = new Map<HeartbeatTarget, number>();

  private readonly sendPing: (target: HeartbeatTarget) => void;
  private readonly options: HeartbeatOptions;

  constructor(sendPing: (target: HeartbeatTarget) => void, options: HeartbeatOptions = {}) {
    this.sendPing = sendPing;
    this.options = options;
  }

  get intervalMs(): number {
    return this.options.intervalMs ?? 30_000;
  }

  private get maxMissed(): number {
    return this.options.maxMissed ?? 2;
  }

  start(target: HeartbeatTarget): void {
    this.stop(target);
    this.lastSeen.set(target, Date.now());
    this.missed.set(target, 0);
    const timer = setInterval(() => {
      const seen = this.lastSeen.get(target) ?? 0;
      const idleMs = Date.now() - seen;
      if (idleMs > this.intervalMs * this.maxMissed) {
        const count = (this.missed.get(target) ?? 0) + 1;
        this.missed.set(target, count);
        target.terminate();
        this.stop(target);
        return;
      }
      this.sendPing(target);
    }, this.intervalMs);
    if (typeof timer === 'object' && 'unref' in timer) timer.unref();
    this.timers.set(target, timer);
  }

  /** Records client liveness (pong received); also syncs the target flag. */
  markSeen(target: HeartbeatTarget): void {
    this.lastSeen.set(target, Date.now());
    this.missed.set(target, 0);
    target.markAlive();
  }

  stop(target: HeartbeatTarget): void {
    const timer = this.timers.get(target);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(target);
    }
    this.lastSeen.delete(target);
    this.missed.delete(target);
  }

  stopAll(): void {
    for (const target of [...this.timers.keys()]) {
      this.stop(target);
    }
  }
}
