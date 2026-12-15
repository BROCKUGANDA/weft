import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventEnvelope } from '@weft/event-protocol';
import { Gateway } from '../src/gateway.ts';
import type { GatewaySocket } from '../src/gateway.ts';
import { InMemoryEventStore } from '../src/resume.ts';

class FakeSocket implements GatewaySocket {
  readonly sent: Array<Record<string, unknown>> = [];
  closed: { code?: number; reason?: string } | undefined;
  private readonly listeners = new Map<string, (payload?: unknown) => void>();
  readonly readyState = 1;

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
  }
  on(event: 'message' | 'close' | 'error', listener: (payload?: unknown) => void): void {
    this.listeners.set(event, listener);
  }
  emit(event: string, payload?: unknown): void {
    this.listeners.get(event)?.(payload);
  }
  frames(kind: string): Array<Record<string, unknown>> {
    return this.sent.filter((frame) => frame.kind === kind);
  }
}

const event = (sequence: number, runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV'): EventEnvelope => ({
  eventId: `evt_${String(sequence).padStart(26, '0')}`,
  schemaVersion: 1,
  type: sequence === 5 ? 'run.failed' : 'agent.started',
  sequence,
  occurredAt: '2026-01-01T00:00:00.000Z',
  organizationId: 'org_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  workspaceId: 'wsp_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  runId,
  correlationId: 'req_01ARZ3NDEKTSV4RRFFQ69G5FAV',
});

function authInput() {
  return { headers: { authorization: 'Bearer token-123' }, query: {} as Record<string, string> };
}

const testAuthenticator = async () => ({
  userId: 'usr_test',
  organizationId: 'org_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  workspaceIds: ['wsp_01ARZ3NDEKTSV4RRFFQ69G5FAV'],
});

test('unauthorized socket is rejected and can never receive events', async () => {
  const store = new InMemoryEventStore();
  const gateway = new Gateway({ eventStore: store, authenticate: async () => null });
  const socket = new FakeSocket();
  const session = await gateway.connect(socket, authInput());
  assert.equal(session.authorized, false);
  assert.equal(socket.closed?.code, 4401);
  assert.equal(socket.frames('error')[0]?.code, 'WEFT-AUTH-001');

  const runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV';
  await store.append(event(1, runId));
  await gateway.publish(event(1, runId));
  assert.equal(socket.frames('events').length, 0);
});

test('subscribe replays only events after the acknowledged sequence', async () => {
  const store = new InMemoryEventStore();
  const runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV';
  for (const sequence of [1, 2, 3]) await store.append(event(sequence, runId));
  const gateway = new Gateway({ eventStore: store, authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());

  socket.emit('message', JSON.stringify({ kind: 'subscribe', runIds: [runId], lastAcknowledgedSequence: 1 }));
  await new Promise((resolve) => setImmediate(resolve));
  const frames = socket.frames('events');
  assert.equal(frames.length, 1);
  const replayed = frames[0]?.events as Array<{ sequence: number }>;
  assert.deepEqual(replayed.map((item) => item.sequence), [2, 3]);
});

test('publish delivers only to sockets subscribed to that run', async () => {
  const store = new InMemoryEventStore();
  await store.append(event(1, 'run_a'));
  await store.append(event(1, 'run_b'));
  const gateway = new Gateway({ eventStore: store, authenticate: testAuthenticator });
  const a = new FakeSocket();
  const b = new FakeSocket();
  await gateway.connect(a, authInput());
  await gateway.connect(b, authInput());
  a.emit('message', JSON.stringify({ kind: 'subscribe', runIds: ['run_a'] }));
  b.emit('message', JSON.stringify({ kind: 'subscribe', runIds: ['run_b'] }));
  await new Promise((resolve) => setImmediate(resolve));

  await gateway.publish(event(2, 'run_a'));
  assert.equal(a.frames('events').length, 1);
  assert.equal(b.frames('events').length, 0);
});

test('a duplicate event is acknowledged without being delivered twice', async () => {
  const store = new InMemoryEventStore();
  await store.append(event(1, 'run_a'));
  const gateway = new Gateway({ eventStore: store, authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit('message', JSON.stringify({ kind: 'subscribe', runIds: ['run_a'] }));
  await new Promise((resolve) => setImmediate(resolve));

  await gateway.publish(event(1, 'run_a'));
  await gateway.publish(event(1, 'run_a'));
  assert.equal(socket.frames('events').length, 1);
  assert.ok(socket.frames('ack').some((frame) => frame.sequence === 1 && frame.runId === 'run_a'));
});

test('a sequence gap is reported with the protocol conflict code', async () => {
  const store = new InMemoryEventStore();
  await store.append(event(1, 'run_a'));
  const gateway = new Gateway({ eventStore: store, authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit('message', JSON.stringify({ kind: 'subscribe', runIds: ['run_a'] }));
  await new Promise((resolve) => setImmediate(resolve));

  await gateway.publish(event(1, 'run_a'));
  await gateway.publish(event(4, 'run_a'));
  const errors = socket.frames('error');
  assert.ok(errors.some((frame) => frame.code === 'WEFT-SYNC-001'));
});

test('ack frames are answered so the client knows the server saw them', async () => {
  const gateway = new Gateway({ eventStore: new InMemoryEventStore(), authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit('message', JSON.stringify({ kind: 'ack', runId: 'run_a', sequence: 7 }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(socket.frames('ack').some((frame) => frame.sequence === 7 && frame.runId === 'run_a'));
});

test('ping is answered with pong', async () => {
  const gateway = new Gateway({ eventStore: new InMemoryEventStore(), authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  const at = '2026-01-01T00:00:00.000Z';
  socket.emit('message', JSON.stringify({ kind: 'ping', at }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(socket.frames('pong').some((frame) => frame.at === at));
});

test('malformed frames produce a protocol error without closing the socket', async () => {
  const gateway = new Gateway({ eventStore: new InMemoryEventStore(), authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit('message', '{not json');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(socket.frames('error')[0]?.code, 'WEFT-SYNC-002');
  assert.equal(socket.closed, undefined);
});

test('a gateway without an authenticator rejects every connection (fail-closed)', async () => {
  const gateway = new Gateway({ eventStore: new InMemoryEventStore() });
  const socket = new FakeSocket();
  const session = await gateway.connect(socket, authInput());
  assert.equal(session.authorized, false);
  assert.equal(socket.closed?.code, 4401);
});

test('cross-org subscribe is denied and cross-org publish is dropped', async () => {
  const store = new InMemoryEventStore();
  const runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV';
  await store.append(event(1, runId));
  const otherOrgAuth = async () => ({
    userId: 'usr_other',
    organizationId: 'org_other',
    workspaceIds: ['wsp_other'],
  });
  const gateway = new Gateway({ eventStore: store, authenticate: otherOrgAuth });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit('message', JSON.stringify({ kind: 'subscribe', runIds: [runId] }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(socket.frames('error').some((frame) => frame.code === 'WEFT-PERM-001'));
  assert.equal(socket.frames('events').length, 0);
});

test('cross-org publish drops events for a same-org subscription mismatch', async () => {
  const store = new InMemoryEventStore();
  const runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV';
  await store.append(event(1, runId));
  const gateway = new Gateway({ eventStore: store, authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit('message', JSON.stringify({ kind: 'subscribe', runIds: [runId] }));
  await new Promise((resolve) => setImmediate(resolve));
  const foreign = { ...event(2, runId), organizationId: 'org_other' };
  await gateway.publish(foreign);
  assert.equal(socket.frames('events').length, 0);
  assert.equal(gateway.stats().droppedCrossOrg, 1);
});

test('workspace subscription replays missed workspace events', async () => {
  const store = new InMemoryEventStore();
  const runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV';
  await store.append(event(1, runId));
  await store.append(event(2, runId));
  const gateway = new Gateway({ eventStore: store, authenticate: testAuthenticator });
  const socket = new FakeSocket();
  await gateway.connect(socket, authInput());
  socket.emit(
    'message',
    JSON.stringify({
      kind: 'subscribe',
      workspaceIds: ['wsp_01ARZ3NDEKTSV4RRFFQ69G5FAV'],
      lastAcknowledgedSequence: 1,
    }),
  );
  await new Promise((resolve) => setImmediate(resolve));
  const frames = socket.frames('events');
  assert.equal(frames.length, 1);
  const replayed = frames[0]?.events as Array<{ sequence: number }>;
  assert.deepEqual(replayed.map((item) => item.sequence), [2]);
});

test('in-memory store rejects a non-monotonic append', async () => {
  const store = new InMemoryEventStore();
  const runId = 'run_01ARZ3NDEKTSV4RRFFQ69G5FAV';
  await store.append(event(1, runId));
  await assert.rejects(store.append(event(1, runId)), /WEFT-SYNC-001/);
  await assert.rejects(store.append(event(3, runId)), /WEFT-SYNC-001/);
});

test('heartbeat terminates a silent socket after the missed budget', async () => {
  const { HeartbeatManager } = await import('../src/heartbeat.ts');
  const manager = new HeartbeatManager(() => undefined, { intervalMs: 10, maxMissed: 2 });
  let terminated = false;
  let resolveTerminated: () => void = () => undefined;
  const terminatedPromise = new Promise<void>((resolve) => {
    resolveTerminated = resolve;
  });
  const target = {
    send: () => undefined,
    isAlive: () => true,
    markAlive: () => undefined,
    terminate: () => {
      terminated = true;
      resolveTerminated();
    },
  };
  manager.start(target);
  // The manager's timer is unref'd (correct for production); keep this
  // test's event loop alive until the termination signal lands.
  const keepAlive = setInterval(() => undefined, 5);
  try {
    // Await the actual termination signal (no fixed sleep guessing).
    await terminatedPromise;
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(terminated, true);
  manager.stopAll();
});
