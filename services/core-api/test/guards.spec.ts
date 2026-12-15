import type { ExecutionContext } from '@nestjs/common';
import { RateLimitGuard } from '../src/common/rate-limit.guard';

function contextFor(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('RateLimitGuard', () => {
  it('keys buckets on userId, then organizationId, then ip', async () => {
    const guard = new RateLimitGuard();
    // Test seam: RateLimitGuard's bucket map is private; reading it here is
    // the only way to assert the exact bucket keys chosen.
    const internal = guard as unknown as { buckets: Map<string, { count: number }> };
    const buckets = internal.buckets;

    await guard.canActivate(
      contextFor({
        'weft.auth': { userId: 'usr_1' },
        'weft.tenant': { organizationId: 'org_1' },
        ip: '10.0.0.1',
        routeKey: 'GET /agents',
        url: '/api/v1/agents',
      }),
    );
    await guard.canActivate(
      contextFor({
        'weft.tenant': { organizationId: 'org_1' },
        ip: '10.0.0.1',
        routeKey: 'GET /agents',
        url: '/api/v1/agents',
      }),
    );
    await guard.canActivate(
      contextFor({ ip: '10.0.0.1', routeKey: 'GET /agents', url: '/api/v1/agents' }),
    );

    expect([...buckets.keys()].sort()).toEqual([
      '10.0.0.1:GET /agents',
      'org_1:GET /agents',
      'usr_1:GET /agents',
    ]);
  });

  it('evicts expired buckets when the map grows beyond 10,000 entries', async () => {
    const guard = new RateLimitGuard();
    // Same private-map test seam as above.
    const internal = guard as unknown as {
      buckets: Map<string, { count: number; resetAt: number }>;
    };
    const buckets = internal.buckets;
    const past = Date.now() - 1000;
    for (let i = 0; i < 10_001; i++) {
      buckets.set(`expired-${i}:GET /x`, { count: 1, resetAt: past });
    }
    expect(buckets.size).toBe(10_001);

    await guard.canActivate(
      contextFor({ ip: '203.0.113.7', routeKey: 'GET /fresh', url: '/api/v1/fresh' }),
    );

    expect(buckets.has('expired-0:GET /x')).toBe(false);
    expect(buckets.has('203.0.113.7:GET /fresh')).toBe(true);
  });
});
