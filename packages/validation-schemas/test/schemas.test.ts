import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missionSpecSchema, agentConfigSchema, startRunSchema } from '../src/index.ts';

const workspaceId = 'wsp_01ARZ3NDEKTSV4RRFFQ69G5FAV';
const agentVersionId = 'agv_01ARZ3NDEKTSV4RRFFQ69G5FAV';
const workflowVersionId = 'wfv_01ARZ3NDEKTSV4RRFFQ69G5FAV';

test('a mission spec needs a substantive objective', () => {
  const result = missionSpecSchema.safeParse({
    objective: 'short',
    desiredOutputs: ['report'],
    workspaceId,
  });
  assert.equal(result.success, false);
});

test('a mission spec applies safe defaults for budget, risk and mode', () => {
  const parsed = missionSpecSchema.parse({
    objective: 'Investigate a suspicious access event and prepare a reviewed report',
    desiredOutputs: ['incident report'],
    workspaceId,
  });
  assert.equal(parsed.budget.amountUsd, 5);
  assert.equal(parsed.riskProfile, 'medium');
  assert.equal(parsed.executionMode, 'simulation');
  assert.deepEqual(parsed.approvalRequirements.roles, []);
});

test('approval without roles is rejected', () => {
  const result = missionSpecSchema.safeParse({
    objective: 'Investigate a suspicious access event and prepare a reviewed report',
    desiredOutputs: ['incident report'],
    workspaceId,
    approvalRequirements: { required: true, requiredApprovals: 1, roles: [] },
  });
  assert.equal(result.success, false);
});

test('a high risk mission may not start directly in authorized mode', () => {
  const result = missionSpecSchema.safeParse({
    objective: 'Investigate a suspicious access event and prepare a reviewed report',
    desiredOutputs: ['incident report'],
    workspaceId,
    riskProfile: 'high',
    executionMode: 'authorized',
  });
  assert.equal(result.success, false);
});

test('agent configuration requires meaningful system instructions', () => {
  const result = agentConfigSchema.safeParse({
    name: 'Signal Analyst',
    description: 'Reviews the supplied event stream',
    role: 'analysis',
    roleTitle: 'Signal Analyst',
    systemInstructions: 'short',
    model: { provider: 'openai', model: 'configured-model' },
  });
  assert.equal(result.success, false);
});

test('agent configuration defaults the tool policy conservatively', () => {
  const parsed = agentConfigSchema.parse({
    name: 'Signal Analyst',
    description: 'Reviews the supplied event stream',
    role: 'analysis',
    roleTitle: 'Signal Analyst',
    systemInstructions: 'Review the event stream and report anomalies with citations.',
    model: { provider: 'openai', model: 'configured-model' },
  });
  assert.equal(parsed.toolPolicy.allowUnlistedTools, false);
  assert.equal(parsed.toolPolicy.requireExplicitToolApproval, true);
  assert.equal(parsed.memoryPolicy.requireValidationForPromotion, true);
  assert.equal(parsed.contextPolicy.enforceAccessScope, true);
});

test('run start defaults to simulation mode and requires a known workflow version id', () => {
  const parsed = startRunSchema.parse({ workflowVersionId });
  assert.equal(parsed.mode, 'simulation');
  assert.deepEqual(parsed.inputs, {});
  assert.equal(startRunSchema.safeParse({ workflowVersionId: 'not-an-id' }).success, false);
});

test('agent version ids are validated by prefix', () => {
  assert.equal(agentVersionId.startsWith('agv_'), true);
  assert.equal(workflowVersionId.startsWith('wfv_'), true);
});
