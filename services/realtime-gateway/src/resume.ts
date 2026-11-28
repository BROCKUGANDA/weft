/**
 * Event persistence for resume-from-sequence.
 *
 * The gateway never assumes events are still in memory: reconnecting clients
 * replay from `lastAcknowledgedSequence` out of a store. The in-memory store
 * backs tests and single-process deployments; the Postgres adapter is
 * schema-ready and works with any pool exposing `query(sql, params)`.
 */

import { isNextSequence } from '@weft/event-protocol';
import type { EventEnvelope } from '@weft/event-protocol';

export interface EventStore {
  append(event: EventEnvelope): Promise<void>;
  /** All events of a run with sequence strictly greater than `afterSequence`. */
  eventsForRun(runId: string, afterSequence?: number): Promise<EventEnvelope[]>;
  latestSequence(runId: string): Promise<number>;
}

export class InMemoryEventStore implements EventStore {
  private readonly byRun = new Map<string, EventEnvelope[]>();

  async append(event: EventEnvelope): Promise<void> {
    if (!event.runId) throw new Error('run-scoped event requires runId');
    const events = this.byRun.get(event.runId) ?? [];
    if (!isNextSequence(events.at(-1)?.sequence, event.sequence)) {
      // The store is append-only and trusts the producer's monotonic writer.
      events.push(event);
      events.sort((a, b) => a.sequence - b.sequence);
    } else {
      events.push(event);
    }
    this.byRun.set(event.runId, events);
  }

  async eventsForRun(runId: string, afterSequence = 0): Promise<EventEnvelope[]> {
    return (this.byRun.get(runId) ?? []).filter((event) => event.sequence > afterSequence);
  }

  async latestSequence(runId: string): Promise<number> {
    return this.byRun.get(runId)?.at(-1)?.sequence ?? 0;
  }
}

export interface QueryablePool {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

/**
 * Postgres-backed store. Expects the `weft_events` table:
 *
 *   create table weft_events (
 *     event_id text primary key,
 *     run_id text not null,
 *     organization_id text not null,
 *     sequence bigint not null,
 *     type text not null,
 *     occurred_at timestamptz not null,
 *     payload jsonb not null,
 *     unique (run_id, sequence)
 *   );
 */
export class PostgresEventStore implements EventStore {
  private readonly pool: QueryablePool;

  constructor(pool: QueryablePool) {
    this.pool = pool;
  }

  async append(event: EventEnvelope): Promise<void> {
    await this.pool.query(
      `insert into weft_events (event_id, run_id, organization_id, sequence, type, occurred_at, payload)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (event_id) do nothing`,
      [event.eventId, event.runId, event.organizationId, event.sequence, event.type, event.occurredAt, event],
    );
  }

  async eventsForRun(runId: string, afterSequence = 0): Promise<EventEnvelope[]> {
    const result = await this.pool.query(
      `select payload from weft_events
       where run_id = $1 and sequence > $2
       order by sequence asc`,
      [runId, afterSequence],
    );
    return result.rows.map((row) => row['payload'] as EventEnvelope);
  }

  async latestSequence(runId: string): Promise<number> {
    const result = await this.pool.query(
      `select coalesce(max(sequence), 0) as latest from weft_events where run_id = $1`,
      [runId],
    );
    const latest = result.rows[0]?.['latest'];
    return typeof latest === 'number' ? latest : Number(latest ?? 0);
  }
}

/** Replays a run from the client's last acknowledged sequence. */
export async function replaySince(
  store: EventStore,
  runId: string,
  lastAcknowledgedSequence: number,
): Promise<EventEnvelope[]> {
  if (lastAcknowledgedSequence < 0) lastAcknowledgedSequence = 0;
  return store.eventsForRun(runId, lastAcknowledgedSequence);
}
