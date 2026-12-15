/**
 * Event persistence for resume-from-sequence.
 *
 * The gateway never assumes events are still in memory: reconnecting clients
 * replay from `lastAcknowledgedSequence` out of a store. All reads are
 * organization-scoped — a run/workspace from another tenant is
 * indistinguishable from a missing one.
 */

import { isNextSequence } from '@weft/event-protocol';
import type { EventEnvelope } from '@weft/event-protocol';

export interface EventStore {
  append(event: EventEnvelope): Promise<void>;
  /** All events of a run in one organization with sequence > afterSequence. */
  eventsForRun(runId: string, organizationId: string, afterSequence?: number): Promise<EventEnvelope[]>;
  /** All events in one workspace of one organization with sequence > afterSequence. */
  eventsForWorkspace(
    organizationId: string,
    workspaceId: string,
    afterSequence?: number,
  ): Promise<EventEnvelope[]>;
  latestSequence(runId: string): Promise<number>;
}

export class InMemoryEventStore implements EventStore {
  private readonly byRun = new Map<string, EventEnvelope[]>();

  async append(event: EventEnvelope): Promise<void> {
    if (!event.runId) throw new Error('run-scoped event requires runId');
    const events = this.byRun.get(event.runId) ?? [];
    const previous = events.at(-1)?.sequence;
    if (!isNextSequence(previous, event.sequence)) {
      // Non-monotonic appends are a producer bug: fail loudly instead of
      // silently sorting corruption into the replay stream.
      throw new Error(
        `WEFT-SYNC-001: non-monotonic sequence ${event.sequence} after ${previous ?? 'none'} for run ${event.runId}`,
      );
    }
    events.push(event);
    this.byRun.set(event.runId, events);
  }

  async eventsForRun(
    runId: string,
    organizationId: string,
    afterSequence = 0,
  ): Promise<EventEnvelope[]> {
    return (this.byRun.get(runId) ?? []).filter(
      (event) => event.sequence > afterSequence && event.organizationId === organizationId,
    );
  }

  async eventsForWorkspace(
    organizationId: string,
    workspaceId: string,
    afterSequence = 0,
  ): Promise<EventEnvelope[]> {
    const out: EventEnvelope[] = [];
    for (const events of this.byRun.values()) {
      for (const event of events) {
        if (
          event.organizationId === organizationId &&
          event.workspaceId === workspaceId &&
          event.sequence > afterSequence
        ) {
          out.push(event);
        }
      }
    }
    return out.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.sequence - b.sequence);
  }

  async latestSequence(runId: string): Promise<number> {
    return this.byRun.get(runId)?.at(-1)?.sequence ?? 0;
  }
}

export interface QueryablePool {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  connect?: () => Promise<{
    query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
    release(): void;
  }>;
}

/**
 * Postgres-backed store over the core `workflow_events` table (migration
 * 0001 + `payload` JSONB from 0004). Every operation runs on a client with
 * `app.organization_id` set to the event's tenant so RLS applies; pools
 * without `connect()` (test fakes) fall back to direct queries.
 */
export class PostgresEventStore implements EventStore {
  private readonly pool: QueryablePool;

  constructor(pool: QueryablePool) {
    this.pool = pool;
  }

  private async withClient<T>(
    organizationId: string,
    fn: (query: QueryablePool['query']) => Promise<T>,
  ): Promise<T> {
    if (typeof this.pool.connect === 'function') {
      const client = await this.pool.connect();
      try {
        await client.query('SELECT set_config($1, $2, true)', ['app.organization_id', organizationId]);
        return await fn(client.query.bind(client));
      } finally {
        client.release();
      }
    }
    await this.pool.query('SELECT set_config($1, $2, false)', ['app.organization_id', organizationId]);
    return fn(this.pool.query.bind(this.pool));
  }

  async append(event: EventEnvelope): Promise<void> {
    if (!event.runId) throw new Error('run-scoped event requires runId');
    await this.withClient(event.organizationId, (query) =>
      query(
        `INSERT INTO workflow_events (id, organization_id, run_id, seq, type, occurred_at, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [event.eventId, event.organizationId, event.runId, event.sequence, event.type, event.occurredAt, event],
      ).then(() => undefined),
    );
  }

  async eventsForRun(
    runId: string,
    organizationId: string,
    afterSequence = 0,
  ): Promise<EventEnvelope[]> {
    return this.withClient(organizationId, async (query) => {
      const result = await query(
        `SELECT payload FROM workflow_events
         WHERE organization_id = $1 AND run_id = $2 AND seq > $3
         ORDER BY seq ASC`,
        [organizationId, runId, afterSequence],
      );
      return result.rows
        .map((row) => row['payload'] as EventEnvelope | null)
        .filter((payload): payload is EventEnvelope => payload !== null && payload !== undefined);
    });
  }

  async eventsForWorkspace(
    organizationId: string,
    workspaceId: string,
    afterSequence = 0,
  ): Promise<EventEnvelope[]> {
    return this.withClient(organizationId, async (query) => {
      const result = await query(
        `SELECT payload FROM workflow_events
         WHERE organization_id = $1 AND payload->>'workspaceId' = $2 AND seq > $3
         ORDER BY occurred_at ASC, seq ASC`,
        [organizationId, workspaceId, afterSequence],
      );
      return result.rows
        .map((row) => row['payload'] as EventEnvelope | null)
        .filter((payload): payload is EventEnvelope => payload !== null && payload !== undefined);
    });
  }

  async latestSequence(runId: string): Promise<number> {
    const result = await this.pool.query(
      'SELECT COALESCE(MAX(seq), 0) AS latest FROM workflow_events WHERE run_id = $1',
      [runId],
    );
    const latest = result.rows[0]?.['latest'];
    return typeof latest === 'number' ? latest : Number(latest ?? 0);
  }
}

/** Replays a run from the client's last acknowledged sequence (org-scoped). */
export async function replaySince(
  store: EventStore,
  runId: string,
  organizationId: string,
  lastAcknowledgedSequence: number,
): Promise<EventEnvelope[]> {
  if (lastAcknowledgedSequence < 0) lastAcknowledgedSequence = 0;
  return store.eventsForRun(runId, organizationId, lastAcknowledgedSequence);
}
