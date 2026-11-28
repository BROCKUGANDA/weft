import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeTopology, type WorkflowGraph, type WorkflowNode } from '../src/workflow.ts';
import { EXECUTION_LEVEL_RANK, executionLevelAllows, isActiveRunState, isTerminalRunState } from '../src/ids.ts';

const node = (id: string) =>
  ({
    id: `wfn_${id}`,
    kind: 'agent',
    name: id,
    position: { x: 0, y: 0, z: 0 },
  }) as unknown as WorkflowNode;
const edge = (source: string, target: string) => ({
  id: `wfe_${source}_${target}` as never,
  sourceId: `wfn_${source}` as never,
  targetId: `wfn_${target}` as never,
  type: 'data' as const,
  sourcePort: 'out',
  targetPort: 'in',
  validation: 'valid' as const,
  version: 1,
});

test('topology identifies roots, leaves and depth for a linear graph', () => {
  const graph: WorkflowGraph = {
    nodes: [node('a'), node('b'), node('c')],
    edges: [edge('a', 'b'), edge('b', 'c')],
  };
  const topology = computeTopology(graph);
  assert.deepEqual(topology.roots, ['wfn_a']);
  assert.deepEqual(topology.leaves, ['wfn_c']);
  assert.equal(topology.maxDepth, 3);
  assert.equal(topology.topologicalOrder?.length, 3);
  assert.deepEqual(topology.cyclicNodeIds, []);
});

test('topology reports the nodes participating in a cycle and no topological order', () => {
  const graph: WorkflowGraph = {
    nodes: [node('a'), node('b'), node('c')],
    edges: [edge('a', 'b'), edge('b', 'c'), edge('c', 'a')],
  };
  const topology = computeTopology(graph);
  assert.equal(topology.topologicalOrder, null);
  assert.equal(topology.cyclicNodeIds.length, 3);
});

test('topology ignores edges that reference unknown nodes', () => {
  const graph: WorkflowGraph = {
    nodes: [node('a')],
    edges: [edge('a', 'missing')],
  };
  const topology = computeTopology(graph);
  assert.equal(topology.topologicalOrder?.length, 1);
  assert.deepEqual(topology.cyclicNodeIds, []);
});

test('execution levels are ordered observe < prepare < review < execute', () => {
  assert.ok(EXECUTION_LEVEL_RANK.observe < EXECUTION_LEVEL_RANK.prepare);
  assert.ok(EXECUTION_LEVEL_RANK.prepare < EXECUTION_LEVEL_RANK.review);
  assert.ok(EXECUTION_LEVEL_RANK.review < EXECUTION_LEVEL_RANK.execute);
  assert.equal(executionLevelAllows('review', 'execute'), false);
  assert.equal(executionLevelAllows('execute', 'observe'), true);
  assert.equal(executionLevelAllows('observe', 'observe'), true);
});

test('run state terminality is consistent and mutually exclusive', () => {
  for (const state of ['completed', 'failed', 'cancelled', 'expired'] as const) {
    assert.equal(isTerminalRunState(state), true);
    assert.equal(isActiveRunState(state), false);
  }
  for (const state of ['queued', 'running', 'paused', 'waiting_for_approval'] as const) {
    assert.equal(isActiveRunState(state), true);
    assert.equal(isTerminalRunState(state), false);
  }
});
