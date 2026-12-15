/**
 * Per-socket subscription state.
 *
 * A subscription matches events by runIds and/or workspaceIds. It tracks the
 * last sequence delivered per run so duplicates are ignored and out-of-order
 * deliveries are reported with the exact missing ranges (protocol parity via
 * `findSequenceGap`).
 */

import { findSequenceGap } from '@weft/event-protocol';
import type { EventEnvelope } from '@weft/event-protocol';

export interface SubscriptionCriteria {
  runIds: string[];
  workspaceIds: string[];
}

export class Subscription {
  private readonly lastSentByRun = new Map<string, number>();

  readonly id: string;
  private criteria: SubscriptionCriteria;

  constructor(id: string, criteria: SubscriptionCriteria) {
    this.id = id;
    this.criteria = criteria;
  }

  update(criteria: SubscriptionCriteria): void {
    this.criteria = criteria;
  }

  /** Current subscription criteria (defensive copy). */
  criteriaSnapshot(): SubscriptionCriteria {
    return { runIds: [...this.criteria.runIds], workspaceIds: [...this.criteria.workspaceIds] };
  }

  matches(event: EventEnvelope): boolean {
    if (event.runId && this.criteria.runIds.includes(event.runId)) return true;
    if (event.workspaceId && this.criteria.workspaceIds.includes(event.workspaceId)) return true;
    return false;
  }

  /** Sequence previously delivered for a run (undefined when unknown). */
  lastSent(runId: string): number | undefined {
    return this.lastSentByRun.get(runId);
  }

  setLastSent(runId: string, sequence: number): void {
    this.lastSentByRun.set(runId, sequence);
  }

  /** Runs already known to this subscription. */
  knownRuns(): string[] {
    return [...this.lastSentByRun.keys()];
  }
}

export interface DeliveryDecision {
  deliver: boolean;
  duplicate: boolean;
  /** Missing sequences between the last delivered and this event. */
  missing: number[];
}

/** Duplicate/out-of-order policy for one incoming event on one subscription. */
export function decideDelivery(subscription: Subscription, event: EventEnvelope): DeliveryDecision {
  const runId = event.runId ?? '__no_run__';
  const last = subscription.lastSent(runId);
  if (last !== undefined) {
    if (event.sequence <= last) {
      return { deliver: false, duplicate: true, missing: [] };
    }
    if (event.sequence > last + 1) {
      const missing: number[] = [];
      for (let sequence = last + 1; sequence < event.sequence; sequence += 1) {
        missing.push(sequence);
      }
      // cross-check with the protocol primitive (also detects duplicates)
      const { missing: protocolMissing } = findSequenceGap([last, event.sequence]);
      return { deliver: true, duplicate: false, missing: protocolMissing.length > 0 ? protocolMissing : missing };
    }
  }
  return { deliver: true, duplicate: false, missing: [] };
}

export class SubscriptionRegistry {
  private readonly subscriptions = new Map<string, Subscription>();
  private nextId = 1;

  create(criteria: SubscriptionCriteria): Subscription {
    const subscription = new Subscription(`sub_${this.nextId}`, criteria);
    this.nextId += 1;
    this.subscriptions.set(subscription.id, subscription);
    return subscription;
  }

  get(id: string): Subscription | undefined {
    return this.subscriptions.get(id);
  }

  remove(id: string): void {
    this.subscriptions.delete(id);
  }

  all(): Subscription[] {
    return [...this.subscriptions.values()];
  }

  /** Subscriptions interested in the given event. */
  subscribersFor(event: EventEnvelope): Subscription[] {
    return this.all().filter((subscription) => subscription.matches(event));
  }

  get count(): number {
    return this.subscriptions.size;
  }
}
