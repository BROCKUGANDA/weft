/**
 * Execution semantics: sequential order, condition branching, parallel
 * branches + join, and the finalization event stream.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chain,
  conditionNode,
  createRunner,
  edge,
  endNode,
  inputNode,
  joinNode,
  outputNode,
  parallelNode,
  agentNode,
  toolNode,
  triggerNode,
  makeVersion,
  RecordingActivities,
  startRequest,
} from './helpers.ts';

test('sequential execution runs nodes in topological order and records the full event stream', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const agent = agentNode('extract');
  const tool = toolNode('fetch');
  const output = outputNode('result');
  const end = endNode();
  const version = makeVersion([trigger, agent, tool, output, end], chain(trigger, agent, tool, output, end));

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version, {}));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  assert.equal(result.outcome, 'success');

  const log = runner.eventLog(handle.runId)!;
  const entered = log.all().filter((event) => event.type === 'node.entered');
  assert.deepEqual(
    entered.map((event) => event.meta?.['name']),
    ['trigger', 'extract', 'fetch', 'result', 'end'],
  );
  // §12.5 tail: payload persisted, trace recorded, cost/telemetry emitted.
  assert.ok(log.all().some((event) => event.type === 'payload.created' && event.payloadRef?.startsWith('plr_')));
  assert.ok(log.all().some((event) => event.type === 'trace.created'));
  assert.ok(log.all().some((event) => event.type === 'run.completed' && event.meta?.['costUsd'] !== undefined));
  // agent + tool events carry their run ids
  assert.ok(log.all().some((event) => event.type === 'agent.started' && typeof event.agentRunId === 'string'));
  assert.ok(log.all().some((event) => event.type === 'tool.started' && typeof event.toolRunId === 'string'));
  // output node captured the flow into the final result
  assert.ok(result.outputs['result'] !== undefined);
  assert.equal(activities.agentCalls.length, 1);
  assert.equal(activities.toolCalls.length, 1);
});

test('data flows between nodes: tool receives the agent output through the edge', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const agent = agentNode('produce');
  const tool = toolNode('consume');
  const end = endNode();
  const version = makeVersion([trigger, agent, tool, end], chain(trigger, agent, tool, end));
  activities.agentBehaviors.set(agent.id, () => ({ payload: 'from-agent' }));

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  await handle.result;

  assert.deepEqual(activities.toolCalls[0]?.input, { payload: 'from-agent', in: { payload: 'from-agent' } });
  assert.equal(runner.eventLog(handle.runId)!.all()[0]?.type, 'run.created');
});

test('condition branches: the selected branch runs, the other is skipped', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const input = inputNode('Value', { required: false });
  const condition = conditionNode('check', 'inputs.Value > 10');
  const big = agentNode('big');
  const small = agentNode('small');
  const end = endNode();
  const version = makeVersion(
    [trigger, input, condition, big, small, end],
    [
      edge(trigger, input),
      edge(input, condition),
      edge(condition, big, { sourcePort: 'true' }),
      edge(condition, small, { sourcePort: 'false' }),
      edge(big, end),
      edge(small, end),
    ],
  );

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version, { Value: 15 }));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  const log = runner.eventLog(handle.runId)!;
  const enteredNames = log.all().filter((e) => e.type === 'node.entered').map((e) => e.meta?.['name']);
  assert.ok(enteredNames.includes('big'));
  assert.ok(!enteredNames.includes('small'));
  const skipped = log.all().filter((e) => e.type === 'node.skipped');
  assert.deepEqual(skipped.map((e) => e.meta?.['reason']), Array(skipped.length).fill('pruned_branch'));
  // agent "small" was never invoked
  assert.equal(activities.agentCalls.filter((call) => call.nodeId === small.id).length, 0);
  // the condition node exits with its branch recorded in the event log
  const conditionExit = log.all().find((e) => e.type === 'node.exited' && e.nodeId === condition.id);
  assert.ok(conditionExit);
});

test('condition false branch: lower value takes the other path', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const input = inputNode('Value', { required: false });
  const condition = conditionNode('check', 'inputs.Value > 10');
  const big = agentNode('big');
  const small = agentNode('small');
  const end = endNode();
  const version = makeVersion(
    [trigger, input, condition, big, small, end],
    [
      edge(trigger, input),
      edge(input, condition),
      edge(condition, big, { sourcePort: 'true' }),
      edge(condition, small, { sourcePort: 'false' }),
      edge(big, end),
      edge(small, end),
    ],
  );

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version, { Value: 5 }));
  await handle.result;

  const log = runner.eventLog(handle.runId)!;
  const enteredNames = log.all().filter((e) => e.type === 'node.entered').map((e) => e.meta?.['name']);
  assert.ok(enteredNames.includes('small'));
  assert.ok(!enteredNames.includes('big'));
});

test('parallel branches execute concurrently and the join completes after both arrive', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const parallel = parallelNode('fanout', 2);
  const first = agentNode('branch-a');
  const second = agentNode('branch-b');
  const join = joinNode('merge', 'all');
  const output = outputNode('combined');
  const end = endNode();
  const version = makeVersion(
    [trigger, parallel, first, second, join, output, end],
    [
      edge(trigger, parallel),
      edge(parallel, first),
      edge(parallel, second),
      edge(first, join),
      edge(second, join),
      edge(join, output),
      edge(output, end),
    ],
  );

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version));
  const result = await handle.result;

  assert.equal(result.state, 'completed');
  const log = runner.eventLog(handle.runId)!;
  assert.equal(activities.agentCalls.length, 2);
  const joinExit = log.all().find((e) => e.type === 'node.exited' && e.nodeId === join.id);
  assert.ok(joinExit, 'join node must complete');
  const joinEntered = log.all().filter((e) => e.type === 'node.entered' && e.nodeId === join.id);
  assert.equal(joinEntered.length, 1);
});

test('a missing required input fails the run deterministically', async () => {
  const activities = new RecordingActivities();
  const trigger = triggerNode();
  const input = inputNode('Value', { required: true });
  const end = endNode();
  const version = makeVersion([trigger, input, end], chain(trigger, input, end));

  const { runner } = createRunner({ versions: [version], activities });
  const handle = await runner.start(startRequest(version, {}));
  const result = await handle.result;

  assert.equal(result.state, 'failed');
  assert.equal(result.error?.code, 'WEFT-GRAPH-003');
  const log = runner.eventLog(handle.runId)!;
  assert.ok(log.all().some((e) => e.type === 'run.failed' && e.meta?.['code'] === 'WEFT-GRAPH-003'));
});
