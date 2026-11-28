import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, of, switchMap } from 'rxjs';
import { IDEMPOTENT_KEY, IDEMPOTENT_ROUTE_KEY } from './idempotent.decorator';
import { correlationIdOf } from './correlation.middleware';
import type { TenantStore } from '../repositories/store';
import { STORE } from '../repositories/store.module';

interface IdempotencyRecord {
  id: string;
  organizationId: string;
  route: string;
  key: string;
  responseStatus: number;
  response: { data: unknown } | null;
  createdAt: string;
}

/**
 * Stores the first response of an `@Idempotent()` handler under
 * `organizationId + route + key` and replays it verbatim on retries.
 * Replay is a pure read — stored state is never mutated twice.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    @Inject(STORE) private readonly store: TenantStore,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const isIdempotent = this.reflector.getAllAndOverride<boolean>(IDEMPOTENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!isIdempotent) return next.handle();

    const route =
      this.reflector.getAllAndOverride<string>(IDEMPOTENT_ROUTE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? context.getHandler().name;

    const request = context.switchToHttp().getRequest();
    const body = (request.body ?? {}) as Record<string, unknown>;
    const headerKey = request.headers?.['idempotency-key'];
    const rawKey =
      typeof headerKey === 'string' && headerKey.length > 0
        ? headerKey
        : typeof body.idempotencyKey === 'string' && body.idempotencyKey.length >= 8
          ? (body.idempotencyKey as string)
          : undefined;
    // Run start declares its key inside the validated body; everything else
    // uses the header. Missing key ⇒ plain execution (not idempotent).
    if (!rawKey) return next.handle();

    const organizationId =
      (request['weft.tenant'] as { organizationId?: string } | undefined)?.organizationId ?? '';
    const recordId = `idem_${Buffer.from(`${organizationId}:${route}:${rawKey}`)
      .toString('base64url')
      .slice(0, 26)
      .padEnd(26, '0')}`;

    return this.store.get<IdempotencyRecord>('idempotency_keys', recordId).then((existing) => {
      if (
        existing &&
        existing.organizationId === organizationId &&
        existing.route === route &&
        existing.key === rawKey &&
        existing.response
      ) {
        return of(existing.response);
      }
      return next.handle().pipe(
        switchMap(async (data: unknown) => {
          await this.store.put('idempotency_keys', {
            id: recordId,
            organizationId,
            route,
            key: rawKey,
            responseStatus: 201,
            response: { data },
            createdAt: new Date().toISOString(),
          } satisfies IdempotencyRecord);
          return data;
        }),
      );
    });
  }
}
