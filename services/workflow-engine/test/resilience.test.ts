/**
 * Resilience semantics: retry with backoff, exception-handler routing,
 * checkpoints and branching, cancellation and pause/resume, and the event
 * log sequence invariants.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agentNode,
  approvalGateNode,
  chain,
  createRunner,
  edge,
  endNode,
  exceptionHandlerNode,
  inputNode,
  makeVersion,
  RecordingActivities,
  retryNode,
  startRequest,
  toolNode,
  transformNode,
  triggerNode,
  waitFor,
} from './helpers.ts';
import { RunEventLog } from '../src/events/event-log.ts';
import { InMemoryCheckpointStore } from '../src/checkpoints/checkpoint-store.ts';

test('retry with exponential backoff: failing tool succeeds on the third attempt', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('flaky', { maxRetries: 2 });
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));
  activities.toolBehaviors.set(tool.id, (_input, call) => {
    if (call < 3) throw new Error('connection reset');
    return { ok: true, attempt: call };
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  assert.equal(activities.toolCalls.length, 3);
  const log = runner.eventLog(handle.runId)!;
  const retries = log.all().filter((e) => e.type === 'tool.retry');
  assert.equal(retries.length, 2);
  // exponential backoff: 100ms then 200ms
  assert.deepEqual(retries.map((e) => e.meta?.['delayMs']), [100, 200]);
  assert.deepEqual(activities.delays, [100, 200]);
  assert.ok(log.all().filter((e) => e.type === 'tool.failed').length === 2);
  assert.ok(log.all().some((e) => e.type === 'tool.completed'));
});

test('retry exhausted with no handler fails the run', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('broken', { maxRetries: 1 });
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));
  activities.toolBehaviors.set(tool.id, () => {
    throw new Error('permanently broken');
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  assert.equal(activities.toolCalls.length, 2); // 1 initial + 1 retry
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'run.failed' && e.meta?.['code'] === 'WEFT-TOOL-003'));
});

test('retry node establishes a scoped retry policy with fixed backoff', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const retry = retryNode('retry-scope', { backoff: 'fixed', initialDelayMs: 50, maxAttempts: 3, backoffFactor: 2 });
  const tool = toolNode('flaky');
  const end = endNode();
  const version = makeVersion([trigger, retry, tool, end], chain(trigger, retry, tool, end));
  activities.toolBehaviors.set(tool.id, (_input, call) => {
    if (call < 3) throw new Error('still failing');
    return { ok: call };
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  const log = runner.eventLog(handle.runId)!;
  assert.deepEqual(
    log.all().filter((e) => e.type === 'tool.retry').map((e) => e.meta?.['delayMs']),
    [50, 50],
  );
  assert.equal(activities.toolCalls.length, 3);
});

test('exception handler routes a failed node to its fallback and the run completes', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('primary', { retryable: false });
  const handler = exceptionHandlerNode('on-tool-failure', { action: 'fallback' });
  const fallback = transformNode('fallback', { value: 'out' });
  handler.fallbackNodeId = fallback.id;
  const end = endNode();
  const version = makeVersion(
    [trigger, tool, handler, fallback, end],
    [
      edge(trigger, tool),
      edge(tool, end),
      edge(tool, handler, { type: 'error' }),
      edge(handler, fallback),
      edge(fallback, end),
    ],
  );
  activities.toolBehaviors.set(tool.id, () => {
    throw new Error('downstream unavailable');
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  const log = runner.eventLog(handle.runId)!;
  // handler entered with routing metadata, then the fallback node executed
  const handlerEntry = log.all().find((e) => e.type === 'node.entered' && e.nodeId === handler.id);
  assert.ok(handlerEntry);
  assert.equal(handlerEntry!.meta?.['action'], 'fallback');
  assert.ok(log.all().some((e) => e.type === 'node.entered' && e.nodeId === fallback.id));
  assert.ok(log.all().some((e) => e.type === 'run.completed'));
});

test('exception handler with action=retry re-runs the failed node', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('flaky-primary', { retryable: false });
  const handler = exceptionHandlerNode('retry-handler', { action: 'retry' });
  const end = endNode();
  const version = makeVersion(
    [trigger, tool, handler, end],
    [edge(trigger, tool), edge(tool, end), edge(tool, handler, { type: 'error' }), edge(handler, end)],
  );
  activities.toolBehaviors.set(tool.id, (_input, call) => {
    if (call < 2) throw new Error('transient');
    return { recovered: call };
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  assert.equal(activities.toolCalls.length, 2);
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'node.entered' && e.nodeId === handler.id && e.meta?.['action'] === 'retry'));
  assert.ok(log.all().some((e) => e.type === 'node.exited' && e.meta?.['recoveredBy'] === handler.id));
});

test('exception handler with action=notify absorbs the failure and continues', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('reporting', { retryable: false });
  const handler = exceptionHandlerNode('notify-handler', { action: 'notify' });
  const end = endNode();
  const version = makeVersion(
    [trigger, tool, handler, end],
    [edge(trigger, tool), edge(tool, end), edge(tool, handler, { type: 'error' }), edge(handler, end)],
  );
  activities.toolBehaviors.set(tool.id, () => {
    throw new Error('non-critical');
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'node.entered' && e.nodeId === handler.id && e.meta?.['action'] === 'notify'));
});

test('event sequences are strictly monotonic and gap-free', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('tool', { maxRetries: 1 });
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));
  activities.toolBehaviors.set(tool.id, (_input, call) => {
    if (call === 1) throw new Error('boom');
    return { ok: true };
  });

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  await handle.result;

  const log = runner.eventLog(handle.runId)!;
  const sequences = log.all().map((e) => e.sequence);
  for (let i = 1; i < sequences.length; i += 1) {
    assert.equal(sequences[i], sequences[i - 1]! + 1, 'sequence must increase by exactly one');
  }
  assert.equal(sequences[0], 1);
  log.assertContinuous(); // must not throw
  assert.ok(sequences.length > 10);
});

test('gap detection uses the protocol primitive identically', () => {
  const gaps = RunEventLog.detectGaps([1, 2, 2, 4, 7]);
  assert.deepEqual(gaps.missing, [3, 5, 6]);
  assert.deepEqual(gaps.duplicates, [2]);
  const clean = RunEventLog.detectGaps([1, 2, 3]);
  assert.deepEqual(clean.missing, []);
  assert.deepEqual(clean.duplicates, []);
});

test('checkpoints are created per node and branching creates a NEW run id', async () => {
  const activities = new RecordingActivities();
  const checkpoints = new InMemoryCheckpointStore();
  const trigger = triggerNode();
  const first = agentNode('step-one');
  const second = agentNode('step-two');
  const end = endNode();
  const version = makeVersion([trigger, first, second, end], chain(trigger, first, second, end));

  const { runner } = createRunner({ versions: [version], activities, checkpoints });
  const original = await runner.start(startRequest(version));
  await original.result;

  const list = await checkpoints.list(original.runId);
  assert.ok(list.length >= 3, 'a checkpoint after every completed node');
  const afterFirst = list.find((cp) => cp.name === 'step-one');
  assert.ok(afterFirst);
  assert.ok(afterFirst!.completedOutputs[first.id] !== undefined, 'checkpoint captures prior outputs');

  const branch = await runner.branchFromCheckpoint(original.runId, afterFirst!.id);
  assert.notEqual(branch.runId, original.runId, 'branching always creates a new run id');

  const branchResult = await branch.result;
  assert.equal(branchResult.state, 'completed');
  // the branch run continues from the checkpoint: only the remaining nodes run
  const branchLog = runner.eventLog(branch.runId)!;
  const branchAgentCalls = branchLog.all().filter((e) => e.type === 'agent.started');
  assert.equal(branchAgentCalls.length, 1, 'only step-two re-executes in the branch');
  assert.equal(branchAgentCalls[0]!.nodeId, second.id);
  // the branch run records its provenance
  assert.equal(branchLog.all()[0]?.meta?.['branchedFromRunId'], original.runId);
  assert.equal(branchLog.all()[0]?.meta?.['branchedFromCheckpointId'], afterFirst!.id);
});

test('cancellation during an in-flight activity aborts and cancels the run', async () => {
  const activities = new RecordingActivities();
  const checkpoints = new InMemoryCheckpointStore();
  const trigger = triggerNode();
  const input = inputNode('Value', { required: false });
  const tool = toolNode('long-running');
  const end = endNode();
  const version = makeVersion([trigger, input, tool, end], chain(trigger, input, tool, end));
  // the tool blocks until the run's abort signal fires
  activities.toolBehaviors.set(tool.id, () => new Promise<never>(() => {}));
  const { runner } = createRunner({ versions: [version], activities, checkpoints });
  const handle = await runner.start(startRequest(version, { Value: 1 }));
  await waitFor(() => activities.toolCalls.length === 1);
  await runner.control(handle.runId, 'cancel', { reason: 'operator abort' });
  const result = await handle.result;

  assert.equal(result.state, 'cancelled');
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'run.cancelled'));
});

test('pause takes effect at the next step boundary and resume completes the run', async () => {
  const activities = new RecordingActivities();
  const checkpoints = new InMemoryCheckpointStore();
  const trigger = triggerNode();
  const gate = approvalGateNode('gate');
  const agent = agentNode('after-gate');
  const end = endNode();
  const version = makeVersion([trigger, gate, agent, end], chain(trigger, gate, agent, end));

  const { runner } = createRunner({ versions: [version], activities, checkpoints });
  const handle = await runner.start(startRequest(version));
  await waitFor(() => runner.getState(handle.runId)?.state === 'waiting_for_approval');

  // Pause while waiting, then settle the approval: the run must not advance.
  await runner.control(handle.runId, 'pause', { reason: 'hold' });
  assert.ok(runner.decideApproval(handle.runId, gate.id, 'approved', { id: 'user-9', role: 'reviewer' }));
  await waitFor(() => runner.getState(handle.runId)?.state === 'paused', 1000);
  assert.equal(runner.getState(handle.runId)?.state, 'paused');

  await runner.control(handle.runId, 'resume');
  const result = await handle.result;
  assert.equal(result.state, 'completed');
  assert.equal(activities.agentCalls.length, 1);
});
