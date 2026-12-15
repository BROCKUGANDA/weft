import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InMemoryCheckpointStore } from '../src/checkpoints/checkpoint-store.ts';
import type { ActivityPort, WorkflowCheckpoint } from '../src/types.ts';
import {
  RecordingActivities,
  chain,
  createRunner,
  endNode,
  makeVersion,
  startRequest,
  toolNode,
  triggerNode,
} from './helpers.ts';

/**
 * Temporal semantics proof through the shared GraphExecutor (the Temporal
 * workflow runs the same executor with activity-backed checkpoints/policy):
 * the durable checkpoint hook fires per completed node, and a mid-run policy
 * flip (emergency stop) blocks the next tool node. The Temporal-specific
 * wiring is typechecked via `npm run typecheck:temporal`; a live
 * TestWorkflowEnvironment run is recorded in the verification ledger.
 */

test('checkpoint hook fires per completed node and the store retains them', async () => {
  const activities = new RecordingActivities();
  const saved: WorkflowCheckpoint[] = [];
  (activities as ActivityPort).saveCheckpoint = async (_ctx, checkpoint) => {
    saved.push(checkpoint);
  };
  const trigger = triggerNode();
  const tool = toolNode('first');
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));
  const checkpoints = new InMemoryCheckpointStore();
  const { runner } = createRunner({ versions: [version], activities, checkpoints });

  const handle = await runner.start(startRequest(version));
  const result = await handle.result;
  assert.equal(result.state, 'completed');
  assert.ok(saved.length >= 2, `expected per-node checkpoints, got ${saved.length}`);
  const stored = await checkpoints.list(handle.runId);
  assert.ok(stored.length >= 2);
  assert.ok(saved.some((checkpoint) => checkpoint.nodeId === tool.id));
});

test('a policy flip mid-run (emergency stop) blocks the next tool node', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const first = toolNode('first-tool');
  const second = toolNode('second-tool');
  const end = endNode();
  const version = makeVersion([trigger, first, second, end], chain(trigger, first, second, end));
  let authorizeCalls = 0;
  const { runner } = createRunner({
    versions: [version],
    activities,
    policy: (snapshot) => {
      authorizeCalls += 1;
      return authorizeCalls <= 1
        ? snapshot
        : { ...snapshot, emergencyStop: { active: true, reason: 'mid-run flip' } };
    },
  });

  const handle = await runner.start(startRequest(version));
  const result = await handle.result;
  assert.equal(result.state, 'failed');
  assert.equal(activities.toolCalls.length, 1, 'only the first tool may execute');
});
