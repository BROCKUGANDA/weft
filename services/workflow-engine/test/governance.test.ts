/**
 * Governance semantics: approval gates, policy checks, budget enforcement.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agentNode,
  approvalGateNode,
  chain,
  createRunner,
  endNode,
  RecordingActivities,
  startRequest,
  toolNode,
  triggerNode,
  inputNode,
  conditionNode,
  edge,
  makeVersion,
  waitFor,
} from './helpers.ts';
import { stableHash } from '../src/ids.ts';

test('approval gate pauses the run (waiting_for_approval) and resumes on approval', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const gate = approvalGateNode('deploy-gate');
  const agent = agentNode('execute');
  const end = endNode();
  const version = makeVersion([trigger, gate, agent, end], chain(trigger, gate, agent, end));

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));

  await waitFor(() => runner.getState(handle.runId)?.state === 'waiting_for_approval');
  const log = runner.eventLog(handle.runId)!;
  const requested = log.all().find((e) => e.type === 'approval.requested');
  assert.ok(requested, 'approval.requested must be emitted');
  const fingerprint = requested!.meta?.['fingerprint'] as string;
  assert.ok(fingerprint, 'approval binds to an operation fingerprint');

  const approved = runner.decideApproval(handle.runId, gate.id, 'approved', {
    id: 'user-1',
    role: 'reviewer',
  });
  assert.ok(approved, 'approval decision accepted');

  const result = await handle.result;
  assert.equal(result.state, 'completed');
  assert.ok(log.all().some((e) => e.type === 'approval.completed' && e.meta?.['decision'] === 'approved'));
  assert.equal(activities.agentCalls.length, 1);
});

test('a rejected approval fails the run', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const gate = approvalGateNode('deploy-gate');
  const end = endNode();
  const version = makeVersion([trigger, gate, end], chain(trigger, gate, end));

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  await waitFor(() => runner.getState(handle.runId)?.state === 'waiting_for_approval');

  assert.ok(runner.decideApproval(handle.runId, gate.id, 'rejected', { id: 'user-2', role: 'reviewer' }));
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'approval.completed' && e.meta?.['decision'] === 'rejected'));
  assert.ok(log.all().some((e) => e.type === 'run.failed'));
  assert.equal(activities.agentCalls.length, 0);
});

test('an approval decision bound to a mismatched fingerprint is ignored', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const gate = approvalGateNode('deploy-gate');
  const end = endNode();
  const version = makeVersion([trigger, gate, end], chain(trigger, gate, end));

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  await waitFor(() => runner.getState(handle.runId)?.state === 'waiting_for_approval');

  const wrong = stableHash('totally-different');
  assert.throws(
    () =>
      runner.decideApproval(handle.runId, gate.id, 'approved', {
        id: 'user-3',
        role: 'reviewer',
        fingerprint: wrong,
      }),
    /WEFT-POLICY-001/,
    'fingerprint mismatch must surface WEFT-POLICY-001',
  );
  assert.equal(runner.getState(handle.runId)?.state, 'waiting_for_approval');
});

test('emergency stop aborts the run before any consequential step', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('deploy');
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));

  const { runner } = createRunner({
    versions: [version],
    activities,
    policy: (snapshot) => ({
      ...snapshot,
      emergencyStop: { active: true, reason: 'incident SEV-1' },
    }),
  });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  assert.equal(activities.toolCalls.length, 0, 'no tool may execute under emergency stop');
  const log = runner.eventLog(handle.runId)!;
  const blocked = log.all().find((e) => e.type === 'policy.blocked');
  assert.ok(blocked);
  assert.equal(blocked!.meta?.['code'], 'WEFT-POLICY-002');
  assert.ok(log.all().some((e) => e.type === 'run.failed' && e.meta?.['code'] === 'WEFT-POLICY-002'));
});

test('execution level above the granted level is denied', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('write-back', { requiredExecutionLevel: 'execute' });
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));

  const { runner } = createRunner({
    versions: [version],
    activities,
    policy: (snapshot) => ({ ...snapshot, defaultExecutionLevel: 'observe' }),
  });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  assert.equal(activities.toolCalls.length, 0);
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'policy.blocked' && e.meta?.['code'] === 'WEFT-PERM-002'));
});

test('denied tools are rejected by the allow/deny list', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('delete-rows');
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));

  const { runner } = createRunner({
    versions: [version],
    activities,
    policy: (snapshot) => ({ ...snapshot, deniedToolIds: [tool.toolDefinitionId] }),
  });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  assert.ok(
    runner.eventLog(handle.runId)!.all().some((e) => e.type === 'policy.blocked' && e.meta?.['code'] === 'WEFT-PERM-001'),
  );
});

test('policy can require a human approval before a consequential step', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const tool = toolNode('send-email', { requiredExecutionLevel: 'execute' });
  const end = endNode();
  const version = makeVersion([trigger, tool, end], chain(trigger, tool, end));

  const { runner } = createRunner({
    versions: [version],
    activities,
    policy: (snapshot) => ({
      ...snapshot,
      defaultExecutionLevel: 'execute',
      requireApprovalForLevel: { execute: true },
    }),
  });
  const handle = await runner.start(startRequest(version));
  await waitFor(() => runner.getState(handle.runId)?.state === 'waiting_for_approval');

  const log = runner.eventLog(handle.runId)!;
  // the tool has not been invoked yet — approval comes first
  assert.equal(activities.toolCalls.length, 0);
  assert.ok(log.all().some((e) => e.type === 'approval.requested'));

  assert.ok(runner.decideApproval(handle.runId, tool.id, 'approved', { id: 'user-4', role: 'reviewer' }));
  const result = await handle.result;
  assert.equal(result.state, 'completed');
  assert.equal(activities.toolCalls.length, 1);
});

test('budget enforcement: exceeding the cost budget emits budget.exceeded and fails the run', async () => {
  const activities = new RecordingActivities();
  activities.costPerCall = { costUsd: 5, tokens: 100 };
  const trigger = triggerNode();
  const agent = agentNode('expensive');
  const end = endNode();
  const version = makeVersion([trigger, agent, end], chain(trigger, agent, end));

  const { runner } = createRunner({ versions: [version], activities });
  const request = { ...startRequest(version), budget: { maxCostUsd: 1, warnAtPercent: 10, maxTokens: 100000 } };
  const handle = await runner.start(request);
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'budget.exceeded'));
  assert.ok(log.all().some((e) => e.type === 'run.failed' && e.meta?.['code'] === 'WEFT-RUN-002'));
});

test('budget warning is emitted when crossing the warn threshold, run continues', async () => {
  const activities = new RecordingActivities();
  activities.costPerCall = { costUsd: 0.5, tokens: 10 };
  const trigger = triggerNode();
  const input = inputNode('Value', { required: false });
  const condition = conditionNode('route', 'inputs.Value > 10');
  const a = agentNode('a');
  const b = agentNode('b');
  const end = endNode();
  const version = makeVersion(
    [trigger, input, condition, a, b, end],
    [edge(trigger, input), edge(input, condition), edge(condition, a, { sourcePort: 'true' }), edge(condition, b, { sourcePort: 'false' }), edge(a, end), edge(b, end)],
  );

  const { runner } = createRunner({ versions: [version], activities });
  const request = { ...startRequest(version, { Value: 15 }), budget: { maxCostUsd: 10, warnAtPercent: 1, maxTokens: 100000 } };
  const handle = await runner.start(request);
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'budget.warning'));
  assert.ok(!log.all().some((e) => e.type === 'budget.exceeded'));
});
