import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { logger } from './logger';
import { WeftException } from './weft-error';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter per principal (user id or IP) + route class.
 * Uses Redis when `WEFT_REDIS_URL` is set, otherwise an in-process window —
 * both reject with `WEFT-INT-001` and `retryable: true`.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();
  private readonly requestsPerMinute = Number(process.env.WEFT_RATE_LIMIT_RPM ?? 300);
  private readonly redis: { incr: (key: string) => Promise<number>; expire: (key: string, s: number) => Promise<unknown>; pttl: (key: string) => Promise<number> } | null =
    process.env.WEFT_REDIS_URL ? lazyRedis() : null;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    // Guard order is Auth → Tenant → RateLimit, so an authenticated
    // principal (or its tenant) is available here; IP is the last resort
    // for genuinely public routes.
    const principal =
      (request['weft.auth'] as { userId?: string } | undefined)?.userId ??
      (request['weft.tenant'] as { organizationId?: string } | undefined)?.organizationId ??
      request.ip ??
      'anonymous';
    const routeClass = request.routeKey ?? (request.url ?? '').split('?')[0] ?? 'unknown';
    const key = `${principal}:${routeClass}`;

    const limit = Number(request['weft.rateLimitOverride'] ?? this.requestsPerMinute);
    if (limit <= 0) return true;

    if (this.redis) {
      try {
        const now = Math.floor(Date.now() / 60000);
        const windowKey = `weft:rl:${key}:${now}`;
        const count = await this.redis.incr(windowKey);
        if (count === 1) {
          await this.redis.expire(windowKey, 70);
        }
        if (count > limit) {
          throw WeftException.rateLimited();
        }
        return true;
      } catch (error) {
        if (error instanceof WeftException) throw error;
        logger.warn(
          { event: 'rate_limit_redis_fallback', err: error instanceof Error ? error.message : String(error) },
          'Redis rate limiter unavailable — falling back to memory',
        );
      }
    }

    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (this.buckets.size > 10_000) {
        for (const [candidate, candidateBucket] of this.buckets) {
          if (candidateBucket.resetAt <= now) this.buckets.delete(candidate);
        }
      }
      this.buckets.set(key, { count: 1, resetAt: now + 60000 });
      return true;
    }
    bucket.count++;
    if (bucket.count > limit) {
      throw WeftException.rateLimited();
    }
    return true;
  }
}

function lazyRedis(): {
  incr: (key: string) => Promise<number>;
  expire: (key: string, s: number) => Promise<unknown>;
  pttl: (key: string) => Promise<number>;
} {
  // Deferred connect keeps the memory driver usable without a running
  // Redis; the ioredis module itself is a static dependency.
  let client: Redis | null = null;
  const connect = (): Redis => {
    if (!client) {
      client = new Redis(process.env.WEFT_REDIS_URL!);
    }
    return client;
  };
  return {
    incr: (key) => connect().incr(key),
    expire: (key, s) => connect().expire(key, s),
    pttl: (key) => connect().pttl(key),
  };
}
