import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { correlationMiddleware } from '../src/common/correlation.middleware';
import { ulid } from '../src/common/ulid';
import { STORE } from '../src/repositories/store.symbol';
import { AgentRuntimeHttpClient, type AgentRuntimePort } from '../src/modules/runs/agent-runtime.client';

/**
 * INCIDENT WEAVE flagship E2E (in-memory store, fake agent-runtime port):
 * the demo mission fixture drives a real run through the wired path —
 * trigger -> approval gate -> agent activity -> completion — and the run
 * inputs must carry the fixture objective/constraint text to the runtime.
 */
describe('INCIDENT WEAVE e2e (fixture-driven run)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let organizationId: string;
  let workspaceId: string;
  let workflowVersionId: string;
  const agentRunInputs: string[] = [];

  const fixture = JSON.parse(
    readFileSync(resolve(__dirname, '../../../data/demo-missions/incident-weave.json'), 'utf8'),
  ) as { objective: string; desiredOutputs: string[]; constraints: string[] };

  const fakeRuntime: AgentRuntimePort = {
    runAgent: async (input) => {
      agentRunInputs.push(JSON.stringify(input));
      return {
        output: {
          summary: 'Failover completed at 03:12 UTC per platform audit trail (evd_incident_001).',
          evidenceIds: ['evd_incident_001', 'evd_incident_002'],
          desiredOutputs: fixture.desiredOutputs,
        },
        costUsd: 0,
        tokens: 128,
      };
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
      .send({ mode: 'dev', email: 'incident-weave@weft.test', displayName: 'Incident Operator' })
      .expect(201);
    token = session.body.data.accessToken;
    const orgs = await http.get('/api/v1/organizations').set('Authorization', `Bearer ${token}`).expect(200);
    organizationId = orgs.body.data[0].id;
    const workspace = await http
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ name: 'Incident workspace' })
      .expect(201);
    workspaceId = workspace.body.data.id;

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
      name: 'Incident Reviewer',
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
      config: { name: 'Incident Reviewer', model: { provider: 'simulation', model: 'simulation' } },
      configHash: 'seed',
      createdAt: now,
    });

    const triggerId = `wfn_${ulid()}`;
    const approvalNodeId = `wfn_${ulid()}`;
    const agentNodeId = `wfn_${ulid()}`;
    const endId = `wfn_${ulid()}`;
    const workflowId = `wfd_${ulid()}`;
    workflowVersionId = `wfv_${ulid()}`;
    const graph = {
      id: workflowVersionId,
      definitionId: workflowId,
      version: 1,
      contentHash: 'incident-weave-graph',
      nodes: [
        { id: triggerId, kind: 'trigger', name: 'Start', position: { x: 0, y: 0, z: 0 }, triggerType: 'manual' },
        {
          id: approvalNodeId,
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
          name: 'Incident reviewer agent',
          position: { x: 2, y: 0, z: 0 },
          agentId,
          agentVersionId,
          toolIds: [],
        },
        { id: endId, kind: 'end', name: 'Done', position: { x: 3, y: 0, z: 0 }, outcome: 'success' },
      ],
      edges: [
        { id: `wfe_${ulid()}`, sourceId: triggerId, targetId: approvalNodeId, type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid' },
        { id: `wfe_${ulid()}`, sourceId: approvalNodeId, targetId: agentNodeId, type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid' },
        { id: `wfe_${ulid()}`, sourceId: agentNodeId, targetId: endId, type: 'data', sourcePort: 'out', targetPort: 'in', validation: 'valid' },
      ],
    };
    await store.put('workflow_definitions', {
      id: workflowId,
      organizationId,
      workspaceId,
      name: 'INCIDENT WEAVE',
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
      contentHash: 'incident-weave-graph',
      createdAt: now,
    });
  });

  afterAll(async () => {
    await app.close();
  });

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

  it('fixture is well-formed', () => {
    expect(fixture.objective).toContain('INC-2041');
    expect(fixture.desiredOutputs.length).toBeGreaterThanOrEqual(3);
    expect(fixture.constraints.length).toBeGreaterThanOrEqual(1);
  });

  it('drives the fixture objective through approval to completion', async () => {
    const started = await http
      .post('/api/v1/runs')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({
        workflowVersionId,
        mode: 'simulation',
        inputs: { objective: fixture.objective, constraints: fixture.constraints },
      })
      .expect(201);
    const runId = started.body.data.id as string;

    await waitForRunState(runId, ['waiting_for_approval']);

    const approvals = await http
      .get('/api/v1/approvals?state=pending&limit=100')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    const approval = (approvals.body.data as Array<{ id: string; runId: string; operation: { fingerprint: string } }>)
      .find((item) => item.runId === runId);
    expect(approval).toBeTruthy();

    await http
      .post(`/api/v1/approvals/${approval!.id}/decision`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ decision: 'approved', operationFingerprint: approval!.operation.fingerprint })
      .expect(201);

    const finalState = await waitForRunState(runId, ['completed']);
    expect(finalState).toBe('completed');

    // The runtime received the fixture objective (INC-2041) in its input.
    expect(agentRunInputs.length).toBeGreaterThanOrEqual(1);
    expect(agentRunInputs.join('\n')).toContain('INC-2041');

    const events = await http
      .get(`/api/v1/runs/${runId}/events?limit=100`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    const types = (events.body.data as Array<{ type: string }>).map((e) => e.type);
    expect(types).toContain('run.created');
    expect(types).toContain('approval.requested');
    expect(types).toContain('agent.started');
    expect(types).toContain('run.completed');
  });
});
