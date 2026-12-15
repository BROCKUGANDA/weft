import { firstValueFrom, from, throwError } from 'rxjs';
import { IdempotencyInterceptor } from '../src/common/idempotency.interceptor';
import { MemoryStore } from '../src/repositories/store';

function fakeReflector() {
  return {
    getAllAndOverride: (key: string) =>
      key === 'weft:idempotent' ? true : key === 'weft:idempotent-route' ? 'test.route' : undefined,
  };
}

function fakeContext(store: MemoryStore) {
  void store;
  const request = {
    method: 'POST',
    url: '/api/v1/runs',
    headers: { 'idempotency-key': 'key-123456789' },
    body: {},
    'weft.tenant': { organizationId: 'org_01J00000000000000000000000' },
  };
  const response: { statusCode?: number } = { statusCode: 201 };
  const context = {
    getHandler: () => function handler() {},
    getClass: () => class { },
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  };
  return { context: context as never, response };
}

describe('IdempotencyInterceptor', () => {
  it('executes a concurrent duplicate only once and replays the stored response', async () => {
    const store = new MemoryStore();
    const interceptor = new IdempotencyInterceptor(fakeReflector() as never, store);
    let executions = 0;
    const slowHandler = () => {
      executions++;
      return from(new Promise<{ id: string }>((resolve) => setTimeout(() => resolve({ id: 'run_1' }), 30)));
    };
    const { context } = fakeContext(store);

    // intercept() returns Promise<Observable>: settle those promises first
    // (attaching handlers synchronously), then subscribe the winner.
    const firstPromise = interceptor.intercept(context, { handle: slowHandler } as never);
    const secondPromise = interceptor.intercept(context, { handle: slowHandler } as never);
    const settled = await Promise.allSettled([firstPromise, secondPromise]);

    // Exactly one execution wins the claim; the duplicate is rejected
    // in-flight with WEFT-SYNC-001 — never a second execution.
    expect(executions).toBe(1);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled');
    const rejected = settled.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    const reason = (rejected[0] as PromiseRejectedResult).reason;
    expect(reason).toMatchObject({ code: 'WEFT-SYNC-001' });

    const winner = (fulfilled[0] as PromiseFulfilledResult<unknown>).value;
    await expect(firstValueFrom(winner as never)).resolves.toEqual({ id: 'run_1' });
    expect(executions).toBe(1);
  });

  it('replays a completed response verbatim for a later retry with the same key', async () => {
    const store = new MemoryStore();
    const interceptor = new IdempotencyInterceptor(fakeReflector() as never, store);
    let executions = 0;
    const handler = () => {
      executions++;
      return from(Promise.resolve({ id: 'run_9' }));
    };
    const { context } = fakeContext(store);

    const first = await firstValueFrom(
      (await interceptor.intercept(context, { handle: handler } as never)) as never,
    );
    const second = await firstValueFrom(
      (await interceptor.intercept(context, { handle: handler } as never)) as never,
    );

    expect(first).toEqual({ id: 'run_9' });
    expect(second).toEqual({ id: 'run_9' });
    expect(executions).toBe(1);
  });

  it('releases the claim when the handler throws so a retry can execute', async () => {
    const store = new MemoryStore();
    const interceptor = new IdempotencyInterceptor(fakeReflector() as never, store);
    const failing = () => throwError(() => new Error('boom'));
    const { context } = fakeContext(store);

    await expect(
      firstValueFrom((await interceptor.intercept(context, { handle: failing } as never)) as never),
    ).rejects.toThrow('boom');

    let executions = 0;
    const succeeding = () => {
      executions++;
      return from(Promise.resolve({ id: 'run_retry' }));
    };
    const retried = await firstValueFrom(
      (await interceptor.intercept(context, { handle: succeeding } as never)) as never,
    );
    expect(retried).toEqual({ id: 'run_retry' });
    expect(executions).toBe(1);
  });
});
