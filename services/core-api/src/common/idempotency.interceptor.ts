import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import { catchError, from, of, switchMap, throwError } from 'rxjs';
import { IDEMPOTENT_KEY, IDEMPOTENT_ROUTE_KEY } from './idempotent.decorator';
import { correlationIdOf } from './correlation.middleware';
import { WeftException } from './weft-error';
import type { TenantStore } from '../repositories/store';
import { STORE } from '../repositories/store.module';

interface IdempotencyRecord {
  id: string;
  organizationId: string;
  route: string;
  key: string;
  state: 'in_flight' | 'completed';
  responseStatus: number;
  response: { data: unknown } | null;
  createdAt: string;
}

/** Canonical claim id: `idem_` + sha256(method + '\n' + path + '\n' + key)[0..26]. */
export function idempotencyRecordId(method: string, path: string, key: string): string {
  const digest = createHash('sha256').update(`${method}\n${path}\n${key}`).digest('hex');
  return `idem_${digest.slice(0, 26)}`;
}

/**
 * Stores the first response of an `@Idempotent()` handler under an atomic
 * claim and replays it verbatim on retries. The claim is taken with
 * `putIfAbsent` before the handler runs: a concurrent duplicate gets
 * `WEFT-SYNC-001` (409) while in flight, or the stored response once
 * completed. The stored `responseStatus` is the actual HTTP status of the
 * completed response. On handler error the claim is deleted so a retry can
 * proceed (a stored error replay would otherwise wedge the key forever).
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
    const response = context.switchToHttp().getResponse() as { statusCode?: number };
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
    const method = String(request.method ?? '');
    const path = String(request.url ?? route).split('?')[0]!;
    const recordId = idempotencyRecordId(method, path, rawKey);
    const now = new Date().toISOString();
    const claim: IdempotencyRecord = {
      id: recordId,
      organizationId,
      route,
      key: rawKey,
      state: 'in_flight',
      responseStatus: 0,
      response: null,
      createdAt: now,
    };

    return this.store.putIfAbsent<IdempotencyRecord>('idempotency_keys', claim).then((won) => {
      if (!won) {
        return this.store.get<IdempotencyRecord>('idempotency_keys', recordId).then((existing) => {
          if (
            existing &&
            existing.organizationId === organizationId &&
            existing.state === 'completed' &&
            existing.response
          ) {
            if (typeof response.statusCode === 'number') {
              response.statusCode = existing.responseStatus;
            }
            return of(existing.response.data);
          }
          throw WeftException.conflict(
            `Idempotent request already in flight (correlation ${correlationIdOf(request)})`,
            'WEFT-SYNC-001',
          );
        });
      }
      return next.handle().pipe(
        switchMap(async (data: unknown) => {
          const responseStatus =
            typeof response.statusCode === 'number' && response.statusCode > 0
              ? response.statusCode
              : 200;
          await this.store.put<IdempotencyRecord>('idempotency_keys', {
            ...claim,
            state: 'completed',
            responseStatus,
            response: { data },
          });
          return data;
        }),
        catchError((error: unknown) =>
          // Release the claim on any handler failure (5xx included) so the
          // operation can be retried instead of wedging on a stored error.
          from(
            this.store.remove('idempotency_keys', recordId, '*').then(
              () => true,
              () => false,
            ),
          ).pipe(switchMap(() => throwError(() => error))),
        ),
      );
    });
  }
}
