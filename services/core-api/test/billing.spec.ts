import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { correlationMiddleware } from '../src/common/correlation.middleware';
import { PaymentProvider } from '../src/modules/billing/payment.provider';

/**
 * Billing: lazy trial creation, read-only enforcement after expiry, honest
 * refusal when no payment provider is configured, and activation after a
 * verified payment. The provider is overridden only for the activation case;
 * everything else runs against the real Paystack adapter (unconfigured).
 */
describe('billing', () => {
  async function createApp(paymentOverride?: unknown): Promise<INestApplication> {
    let builder = Test.createTestingModule({ imports: [AppModule] });
    if (paymentOverride) {
      builder = builder.overrideProvider(PaymentProvider).useValue(paymentOverride);
    }
    const moduleRef = await builder.compile();
    const app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(correlationMiddleware);
    await app.init();
    return app;
  }

  async function signIn(app: INestApplication): Promise<{ http: ReturnType<typeof request>; token: string; organizationId: string }> {
    const http = request(app.getHttpServer());
    const session = await http
      .post('/api/v1/auth/sessions')
      .send({ mode: 'dev', email: `billing-${Date.now()}@weft.test`, displayName: 'Billing Owner' })
      .expect(201);
    const token = session.body.data.accessToken as string;
    const orgs = await http.get('/api/v1/organizations').set('Authorization', `Bearer ${token}`).expect(200);
    return { http, token, organizationId: orgs.body.data[0].id as string };
  }

  const headers = (token: string, organizationId: string) => ({
    Authorization: `Bearer ${token}`,
    'x-organization-id': organizationId,
  });

  describe('trial and unconfigured payment provider', () => {
    let app: INestApplication;
    let http: ReturnType<typeof request>;
    let token: string;
    let organizationId: string;

    beforeAll(async () => {
      app = await createApp();
      ({ http, token, organizationId } = await signIn(app));
    });
    afterAll(async () => app.close());

    it('creates a seven-day trial lazily on the first billing read', async () => {
      const res = await http.get('/api/v1/billing').set(headers(token, organizationId)).expect(200);
      expect(res.body.data.status).toBe('trialing');
      expect(res.body.data.trialDaysLeft).toBe(7);
      expect(res.body.data.accessAllowed).toBe(true);
      expect(res.body.data.paymentProvider).toBe('unconfigured');
      expect(res.body.data.plans[0].id).toBe('pro');
    });

    it('refuses checkout honestly when no payment provider is configured', async () => {
      const res = await http
        .post('/api/v1/billing/checkout')
        .set(headers(token, organizationId))
        .send({ plan: 'pro' })
        .expect(503);
      expect(res.body.error.code).toBe('WEFT-PLATFORM-001');
      expect(res.body.error.message).toContain('Payments are not configured');
    });
  });

  describe('trial expiry', () => {
    let app: INestApplication;
    let http: ReturnType<typeof request>;
    let token: string;
    let organizationId: string;

    beforeAll(async () => {
      // 1.2 s trial for the test; the guard is time-based, not cache-based.
      process.env.WEFT_TRIAL_MINUTES = '0.02';
      app = await createApp();
      ({ http, token, organizationId } = await signIn(app));
    });
    afterAll(async () => {
      delete process.env.WEFT_TRIAL_MINUTES;
      await app.close();
    });

    it('blocks mutations but keeps reads after the trial ends', async () => {
      await http.get('/api/v1/billing').set(headers(token, organizationId)).expect(200);
      await new Promise((resolve) => setTimeout(resolve, 1_400));

      const blocked = await http
        .post('/api/v1/workspaces')
        .set(headers(token, organizationId))
        .send({ name: 'After trial' })
        .expect(403);
      expect(blocked.body.error.code).toBe('WEFT-POLICY-001');
      expect(blocked.body.error.details.upgradePath).toBe('/billing');

      await http.get('/api/v1/workspaces').set(headers(token, organizationId)).expect(200);
      const billing = await http.get('/api/v1/billing').set(headers(token, organizationId)).expect(200);
      expect(billing.body.data.accessAllowed).toBe(false);
      expect(billing.body.data.status).toBe('expired');
    });
  });

  describe('subscription activation', () => {
    let app: INestApplication;
    let http: ReturnType<typeof request>;
    let token: string;
    let organizationId: string;

    beforeAll(async () => {
      app = await createApp({
        configured: true,
        name: 'paystack',
        initialize: async (input: { reference: string }) => ({
          authorizationUrl: 'https://checkout.paystack.test/authorize',
          reference: input.reference,
        }),
        verify: async (reference: string) => ({
          ok: true,
          reference,
          amountUsd: 29,
          currency: 'USD',
          email: 'owner@weft.test',
        }),
      });
      ({ http, token, organizationId } = await signIn(app));
      await http.get('/api/v1/billing').set(headers(token, organizationId)).expect(200);
    });
    afterAll(async () => app.close());

    it('activates the plan only after a verified payment', async () => {
      const checkout = await http
        .post('/api/v1/billing/checkout')
        .set(headers(token, organizationId))
        .send({ plan: 'pro' })
        .expect(201);
      expect(checkout.body.data.authorizationUrl).toBe('https://checkout.paystack.test/authorize');
      const reference = checkout.body.data.reference as string;

      const verified = await http
        .post('/api/v1/billing/verify')
        .set(headers(token, organizationId))
        .send({ reference })
        .expect(201);
      expect(verified.body.data.status).toBe('active');
      expect(verified.body.data.plan).toBe('pro');
      expect(verified.body.data.accessAllowed).toBe(true);
    });
  });
});
