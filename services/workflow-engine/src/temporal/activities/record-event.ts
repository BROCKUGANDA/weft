/**
 * "Record event" activity — durably appends one envelope to the event store
 * (the same store the realtime gateway streams from). The activity is awaited
 * by the workflow so ordering is preserved across replays.
 */

import type { EventEnvelope } from '@weft/event-protocol';

export function createRecordEventActivity(deps: {
  eventStore: { append(envelope: EventEnvelope): Promise<void> };
}) {
  return async (envelope: EventEnvelope): Promise<void> => {
    await deps.eventStore.append(envelope);
  };
}
