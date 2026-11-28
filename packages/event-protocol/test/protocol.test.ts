import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  eventEnvelopeSchema,
  findSequenceGap,
  isNextSequence,
  VISUAL_BINDINGS,
  EVENT_TYPES,
} from '../src/index.ts';

const envelope = (overrides: Record<string, unknown> = {}) => ({
  eventId: 'evt_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  schemaVersion: 1,
  type: 'agent.started',
  sequence: 1,
  occurredAt: '2026-01-01T00:00:00.000Z',
  organizationId: 'org_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  correlationId: 'req_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  ...overrides,
});

test('envelope validates a well formed event', () => {
  const parsed = eventEnvelopeSchema.parse(envelope());
  assert.equal(parsed.type, 'agent.started');
  assert.equal(parsed.sequence, 1);
});

test('envelope rejects an unknown event type and a wrong schema version', () => {
  assert.equal(eventEnvelopeSchema.safeParse(envelope({ type: 'agent.exploded' })).success, false);
  assert.equal(eventEnvelopeSchema.safeParse(envelope({ schemaVersion: 2 })).success, false);
});

test('envelope requires the correlation id', () => {
  const invalid = envelope();
  delete (invalid as Record<string, unknown>).correlationId;
  assert.equal(eventEnvelopeSchema.safeParse(invalid).success, false);
});
test('sequence continuity is checked strictly', () => {
  assert.equal(isNextSequence(undefined, 1), true);
  assert.equal(isNextSequence(1, 2), true);
  assert.equal(isNextSequence(1, 3), false);
  assert.equal(isNextSequence(1, 1), false);
});

test('gap detection reports missing and duplicate sequences', () => {
  const { missing, duplicates } = findSequenceGap([1, 2, 3, 6, 6, 8]);
  assert.deepEqual(missing, [4, 5, 7]);
  assert.deepEqual(duplicates, [6]);
});

test('every event type has a visual binding entry', () => {
  for (const type of EVENT_TYPES) {
    assert.ok(type in VISUAL_BINDINGS, `missing visual binding for ${type}`);
  }
});

test('agent and tool lifecycle events map to the documented visual states', () => {
  assert.equal(VISUAL_BINDINGS['agent.started']?.visualState, 'preparing');
  assert.equal(VISUAL_BINDINGS['agent.completed']?.visualState, 'success');
  assert.equal(VISUAL_BINDINGS['agent.failed']?.visualState, 'failure');
  assert.equal(VISUAL_BINDINGS['tool.started']?.visualState, 'tool_execution');
  assert.equal(VISUAL_BINDINGS['approval.requested']?.filament, 'approval');
  assert.equal(VISUAL_BINDINGS['run.failed']?.filament, 'error');
});
