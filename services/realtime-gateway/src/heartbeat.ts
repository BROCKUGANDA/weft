/**
 * Heartbeat — server pings on an interval, terminates sockets that never
 * answer, and answers client pings with pongs (the protocol defines both
 * directions).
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
  /** Terminates the socket after this many unanswered pings. */
  maxMissed?: number;
}

export class HeartbeatManager {
  private readonly timers = new Map<HeartbeatTarget, ReturnType<typeof setInterval>>();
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
    this.missed.set(target, 0);
    const timer = setInterval(() => {
      if (!target.isAlive()) {
        const count = (this.missed.get(target) ?? 0) + 1;
        this.missed.set(target, count);
        if (count >= this.maxMissed) {
          target.terminate();
          this.stop(target);
          return;
        }
      } else {
        this.missed.set(target, 0);
      }
      target.markAlive();
      this.sendPing(target);
    }, this.intervalMs);
    if (typeof timer === 'object' && 'unref' in timer) timer.unref();
    this.timers.set(target, timer);
  }

  stop(target: HeartbeatTarget): void {
    const timer = this.timers.get(target);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(target);
    }
    this.missed.delete(target);
  }

  stopAll(): void {
    for (const target of [...this.timers.keys()]) {
      this.stop(target);
    }
  }
}
