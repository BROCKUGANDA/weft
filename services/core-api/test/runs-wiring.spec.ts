import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { correlationMiddleware } from '../src/common/correlation.middleware';
import { ulid } from '../src/common/ulid';
import { STORE } from '../src/repositories/store.symbol';
import { AgentRuntimeHttpClient, type AgentRuntimePort } from '../src/modules/runs/agent-runtime.client';

/**
 * Wired execution path: core-api → in-memory workflow runner → activity
 * adapters → (fake) agent-runtime HTTP port + connector gate → realtime.
 * The runtime port is replaced via provider override; everything else
 * (runner, executor, approvals, events, persistence) is the real wiring.
 */
describe('Runs wiring (in-memory runner, fake agent runtime)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let organizationId: string;
  let workspaceId: string;
  let workflowVersionId: string;
  const agentRunCalls: string[] = [];

  const fakeRuntime: AgentRuntimePort = {
    runAgent: async (input) => {
      agentRunCalls.push(input.agentId);
      return { output: { summary: 'agent done' }, costUsd: 0.001, tokens: 42 };
    },
    invokeTool: async () => ({ output: { summary: 'tool done' } }),
    listTools: async () => [],
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AgentRuntimeHttpClient)
      .useValue(fakeRuntime)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(correlationMiddleware);
    await app.init();
    http = request(app.getHttpServer());

    const session = await http
      .post('/api/v1/auth/sessions')
      .send({ mode: 'dev', email: 'wiring@weft.test', displayName: 'Wiring Operator' })
      .expect(201);
    token = session.body.data.accessToken;
    const orgs = await http.get('/api/v1/organizations').set('Authorization', `Bearer ${token}`).expect(200);
    organizationId = orgs.body.data[0].id;
    const workspace = await http
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ name: 'Wiring workspace' })
      .expect(201);
    workspaceId = workspace.body.data.id;

    // Seed agent + published workflow (trigger -> approval_gate -> agent -> end)
    // directly in the store; run lifecycle itself is exercised over HTTP.
    const store = app.get(STORE) as {
      put(table: string, record: Record<string, unknown>): Promise<void>;
    };
    const agentId = `agt_${ulid()}`;
    const agentVersionId = `agv_${ulid()}`;
    const now = new Date().toISOString();
    await store.put('agents', {
      id: agentId,
      organizationId,
      workspaceId,
      name: 'Reviewer',
      role: 'research',
      lifecycleState: 'published',
      currentVersionId: agentVersionId,
      createdBy: 'usr_seed',
      createdAt: now,
      updatedAt: now,
      revision: 1,
    });
    await store.put('agent_versions', {
      id: agentVersionId,
      organizationId,
      agentId,
      version: 1,
      status: 'published',
      config: { name: 'Reviewer', model: { provider: 'simulation', model: 'simulation' } },
      configHash: 'seed',
      createdAt: now,
    });

    const triggerId = `wfn_${ulid()}`;
    const approvalIdNode = `wfn_${ulid()}`;
    const agentNodeId = `wfn_${ulid()}`;
    const endId = `wfn_${ulid()}`;
    const workflowId = `wfd_${ulid()}`;
    workflowVersionId = `wfv_${ulid()}`;
    const graph = {
      id: workflowVersionId,
      definitionId: workflowId,
      version: 1,
      contentHash: 'seed-graph',
      nodes: [
        { id: triggerId, kind: 'trigger', name: 'Start', position: { x: 0, y: 0, z: 0 }, triggerType: 'manual' },
        {
          id: approvalIdNode,
          kind: 'approval_gate',
          name: 'Human review',
          position: { x: 1, y: 0, z: 0 },
          requiredRole: 'reviewer',
          requiredApprovals: 1,
          expiryMinutes: 60,
          bindToOperationFingerprint: true,
          allowedOperations: [`agent:${agentId}`],
        },
        {
          id: agentNodeId,
          kind: 'agent',
          name: 'Reviewer agent',
          position: { x: 2, y: 0, z: 0 },
          agentId,
          agentVersionId,
          toolIds: [],
        },
        { id: endId, kind: 'end', name: 'Done', position: { x: 3, y: 0, z: 0 }, outcome: 'success' },
      ],
      edges: [
        { id: `wfe_${ulid()}`, sourceId: triggerId, targetId: approvalIdNode, type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid' },
        { id: `wfe_${ulid()}`, sourceId: approvalIdNode, targetId: agentNodeId, type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid' },
        { id: `wfe_${ulid()}`, sourceId: agentNodeId, targetId: endId, type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid' },
      ],
    };
    await store.put('workflow_definitions', {
      id: workflowId,
      organizationId,
      workspaceId,
      name: 'Approval workflow',
      currentVersionId: workflowVersionId,
      createdBy: 'usr_seed',
      createdAt: now,
      updatedAt: now,
      revision: 1,
    });
    await store.put('workflow_versions', {
      id: workflowVersionId,
      organizationId,
      workflowId,
      version: 1,
      status: 'published',
      graph,
      contentHash: 'seed-graph',
      createdAt: now,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function startRun(): Promise<string> {
    const response = await http
      .post('/api/v1/runs')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({
        workflowVersionId,
        mode: 'simulation',
        inputs: { objective: 'Investigate the incident thoroughly please' },
      })
      .expect(201);
    return response.body.data.id as string;
  }

  async function waitForRunState(runId: string, states: string[], timeoutMs = 15_000): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    let last = '';
    while (Date.now() < deadline) {
      const response = await http
        .get(`/api/v1/runs/${runId}`)
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', organizationId)
        .expect(200);
      last = response.body.data.state as string;
      if (states.includes(last)) return last;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`run ${runId} did not reach ${states.join('|')} (last=${last})`);
  }

  async function waitForApproval(runId: string): Promise<{ id: string; fingerprint: string }> {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const response = await http
        .get('/api/v1/approvals?state=pending&limit=100')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', organizationId)
        .expect(200);
      const row = (response.body.data as Array<{ id: string; runId: string; operation: { fingerprint: string } }>)
        .find((item) => item.runId === runId);
      if (row) return { id: row.id, fingerprint: row.operation.fingerprint };
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`no pending approval for run ${runId}`);
  }

  async function eventTypes(runId: string): Promise<string[]> {
    const response = await http
      .get(`/api/v1/runs/${runId}/events?limit=100`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    return (response.body.data as Array<{ type: string }>).map((e) => e.type);
  }

  it('pauses at the approval gate, rejects a tampered fingerprint, then completes on a correct approval', async () => {
    // Run A: tampered approval is rejected (WEFT-POLICY-001) and fails the run.
    const runA = await startRun();
    const stateA = await waitForRunState(runA, ['waiting_for_approval']);
    expect(stateA).toBe('waiting_for_approval');
    const approvalA = await waitForApproval(runA);
    const tampered = await http
      .post(`/api/v1/approvals/${approvalA.id}/decision`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ decision: 'approved', operationFingerprint: 'tampered-fingerprint-value' });
    expect(tampered.status).toBe(403);
    expect(tampered.body.error.code).toBe('WEFT-POLICY-001');
    await waitForRunState(runA, ['failed']);
    const typesA = await eventTypes(runA);
    expect(typesA).toContain('run.created');
    expect(typesA).toContain('approval.requested');
    expect(typesA).toContain('run.failed');

    // retry_from_checkpoint on the failed run creates a NEW run; parent unchanged.
    const branched = await http
      .post(`/api/v1/runs/${runA}/control`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ action: 'retry_from_checkpoint' })
      .expect(201);
    const branchRunId = branched.body.data.id as string;
    expect(branchRunId).not.toBe(runA);
    expect(branched.body.data.branchedFromRunId).toBe(runA);
    const parent = await http
      .get(`/api/v1/runs/${runA}`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    expect(parent.body.data.state).toBe('failed');

    // Run B: correct fingerprint resumes to completion through the agent activity.
    const runB = await startRun();
    await waitForRunState(runB, ['waiting_for_approval']);
    const approvalB = await waitForApproval(runB);
    await http
      .post(`/api/v1/approvals/${approvalB.id}/decision`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ decision: 'approved', operationFingerprint: approvalB.fingerprint })
      .expect(201);
    await waitForRunState(runB, ['completed']);
    const typesB = await eventTypes(runB);
    expect(typesB).toContain('agent.started');
    expect(typesB).toContain('run.completed');
    expect(agentRunCalls.length).toBeGreaterThanOrEqual(1);
  });
});
