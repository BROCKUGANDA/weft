import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { correlationMiddleware } from '../src/common/correlation.middleware';

describe('WEFT Core API (in-memory driver)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let organizationId: string;
  let workspaceId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(correlationMiddleware);
    await app.init();
    http = request(app.getHttpServer());

    const session = await http
      .post('/api/v1/auth/sessions')
      .send({ mode: 'dev', email: 'operator@weft.test', displayName: 'Test Operator' })
      .expect(201);
    token = session.body.data.accessToken;

    const orgs = await http
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    organizationId = orgs.body.data[0].id;

    const workspace = await http
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ name: 'Verification workspace' })
      .expect(201);
    workspaceId = workspace.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a correlation id on every response', async () => {
    const response = await http
      .get('/api/v1/platform/health')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(response.headers['x-correlation-id']).toMatch(/^req_[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(response.body.data.state).toBe('healthy');
  });

  it('rejects unauthenticated requests with the WEFT error envelope', async () => {
    const response = await http.get('/api/v1/workspaces').expect(401);
    expect(response.body.error.code).toBe('WEFT-AUTH-001');
    expect(response.body.error.correlationId).toBeDefined();
    expect(response.body.error.occurredAt).toBeDefined();
    expect(response.body.error.retryable).toBe(false);
  });

  it('creates a mission with conservative defaults', async () => {
    const response = await http
      .post('/api/v1/missions')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({
        objective: 'Investigate a suspicious access event and prepare a reviewed report',
        desiredOutputs: ['incident report'],
        workspaceId,
      })
      .expect(201);
    expect(response.body.data).toMatchObject({
      riskProfile: 'medium',
      executionMode: 'simulation',
      approvalRequirements: { required: false, requiredApprovals: 1 },
    });
  });

  it('rejects an ambiguous short objective instead of planning it', async () => {
    const response = await http
      .post('/api/v1/missions')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ objective: 'do it', desiredOutputs: ['report'], workspaceId })
      .expect(422);
    expect(response.body.error.code).toBe('WEFT-DATA-001');
    expect(JSON.stringify(response.body.error.details ?? {})).toContain('objective');
  });

  it('refuses a high-risk mission that starts in authorized mode', async () => {
    const response = await http
      .post('/api/v1/missions')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({
        objective: 'Investigate a suspicious access event and prepare a reviewed report',
        desiredOutputs: ['incident report'],
        workspaceId,
        riskProfile: 'high',
        executionMode: 'authorized',
      })
      .expect(422);
    expect(response.body.error.code).toBe('WEFT-DATA-001');
  });

  it('lists agents with the canonical paginated envelope', async () => {
    const response = await http
      .get('/api/v1/agents')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    expect(response.body).toHaveProperty('data');
    expect(response.body.page).toMatchObject({ limit: expect.any(Number), hasMore: expect.any(Boolean) });
  });

  it('denies cross-tenant access at the repository layer', async () => {
    const otherSession = await http
      .post('/api/v1/auth/sessions')
      .send({ mode: 'dev', email: 'other-tenant@weft.test' })
      .expect(201);
    const otherToken = otherSession.body.data.accessToken;
    const otherOrgs = await http
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    const otherOrgId = otherOrgs.body.data.find((o: { id: string }) => o.id !== organizationId)?.id;
    expect(otherOrgId).toBeDefined();

    const response = await http
      .get(`/api/v1/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-organization-id', otherOrgId)
      .expect(404);
    expect(response.body.error.code).toBe('WEFT-DATA-002');

    // No tenant enumeration: a random (nonexistent) workspace id is
    // indistinguishable from another tenant's workspace — same status,
    // code and message (only the correlation id may differ).
    const missing = await http
      .get('/api/v1/workspaces/wsp_01J00000000000000000000000')
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-organization-id', otherOrgId)
      .expect(404);
    expect(missing.body.error.code).toBe(response.body.error.code);
    expect(missing.body.error.message).toBe(response.body.error.message);
  });

  it('never exposes credential secrets through the connector API', async () => {
    const response = await http
      .get('/api/v1/connectors')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toMatch(/secret|apiKey|accessToken/i);
  });

  it('activates and releases the emergency stop through the policy endpoint', async () => {
    const stopped = await http
      .post('/api/v1/policies/emergency-stop')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ reason: 'verification run' });
    expect([200, 201]).toContain(stopped.status);
    expect(stopped.body.data.emergencyStop.active).toBe(true);

    const current = await http
      .get('/api/v1/policies/current')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .expect(200);
    expect(current.body.data.emergencyStop.active).toBe(true);

    const released = await http
      .post('/api/v1/policies/emergency-stop/release')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', organizationId)
      .send({ reason: 'verification complete' });
    expect([200, 201]).toContain(released.status);
    expect(released.body.data.emergencyStop.active).toBe(false);
  });
});
