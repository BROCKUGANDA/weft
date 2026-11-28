import { applyDecorators, SetMetadata } from '@nestjs/common';

export const IDEMPOTENT_KEY = 'weft:idempotent';
/** Route name used in idempotency-key records. */
export const IDEMPOTENT_ROUTE_KEY = 'weft:idempotent-route';

/**
 * Marks a POST handler as idempotent. Replays carrying the same
 * `idempotency-key` header (or `idempotencyKey` body field) return the
 * originally recorded response instead of re-executing.
 */
export const Idempotent = (route: string): MethodDecorator =>
  applyDecorators(
    SetMetadata(IDEMPOTENT_KEY, true),
    SetMetadata(IDEMPOTENT_ROUTE_KEY, route),
  );
